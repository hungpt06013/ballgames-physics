/* Ballgames Physics – physics engine, sports, modifiers, power-ups and bot AI.
 * Pure logic (no DOM) so it runs both in the browser and in Node for testing. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BGP = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var W = 1600, H = 900, GROUND = 780, CEIL = -700;
  var DT = 1 / 120;
  var ITERS = 3;
  var BALL_MAX = 2300;

  // ---- player geometry (local frame: lx forward, ly up from the feet) ----
  var COM_H = 95, HIP_H = 80, SHOULDER_H = 138;
  var BODY = [[-4, 10, 10], [-3, 44, 9], [0, 78, 14], [0, 103, 15], [0, 128, 15], [2, 158, 19]];
  var LEG = [[36, 8], [67, 9]];
  var NB = BODY.length, NS = NB + LEG.length;
  var HEAD = 5;
  var RAD = new Float64Array(NS);
  for (var ri = 0; ri < NB; ri++) RAD[ri] = BODY[ri][2];
  for (ri = 0; ri < LEG.length; ri++) RAD[NB + ri] = LEG[ri][1];
  var P_MASS = 5, P_INERTIA = 2600;
  var LEG_REST = -0.12, LEG_KICK = 1.95, KICK_REACH = 0;
  // v4.4: in basketball (a sport with limb: 'arm') a press swings the arms instead of the leg - the same two circles
  // (elbow, hand), from the shoulder (ARM_H up from the feet): held ready in front at rest (a ball coming at him meets
  // the hands first), up over the head pressed; a held press keeps them up (a block) and the player upright in the air
  var ARM_H = 132, ARM = [[28, 9], [56, 12]], ARM_REST = 1.0, ARM_UP = 2.75;
  // (v4.6) a ball low on the floor (its centre lower than LOW_BALL_H) just in front of him (up to LOW_BALL_X ahead, a
  // little behind): the arms hang down to ARM_LOW, ready to scoop it - a press swings them up from there, under it
  var ARM_LOW = 0.15, LOW_BALL_H = 75, LOW_BALL_X = 140;
  function armRest(w, p) {
    for (var i = 0; i < w.balls.length; i++) {
      var b = w.balls[i], ax = (b.x - p.x) * p.f;
      if (b.y > GROUND - LOW_BALL_H * p.sc && ax > -25 * p.sc && ax < LOW_BALL_X * p.sc) return ARM_LOW;
    }
    return ARM_REST;
  }
  // a swinging arm throws forward: past the top of the swing the hand moves back, but the ball still leaves with at
  // least ARM_FWD of its direction forward (a throw toward the other basket, never back over the head into his own)
  var ARM_FWD = 0.4, ARM_FWD_UP = Math.sqrt(1 - ARM_FWD * ARM_FWD);
  // ...and no faster than ARM_VMAX px/s (x the power-up's boost): a throw reaches the far basket, but the jump's speed
  // added to the swing no longer sends it off the far backboard all the way back into his own
  var ARM_VMAX = 1450;
  // two players touching for longer than STICK_T s are eased apart, sideways, at up to STICK_V px/s
  var STICK_T = 0.3, STICK_V = 200, STICK_GAP = 3, PAIR = [[0, 0, 1, 2], [0, 0, 3, 4], [0, 0, 0, 5]];
  // 1-factorization pair schedule preserves exact mirror symmetry (0<->2, 1<->3) when teammates and opponents interact at once
  var PAIRD = [[0, 1, 0], [2, 3, 5], [1, 3, 4], [0, 2, 1], [0, 3, 2], [1, 2, 3]];
  // two players overlapping: up to PP_SLOP px is left alone (bodies resting against each other don't shake); deeper
  // overlaps are worked out mostly through speed (moving apart at up to PP_SEP_V px/s, as smoothly as any other motion)
  // and only a little by moving the bodies (at most PP_STEP px per pass), so nobody jumps from one frame to the next
  var PP_SLOP = 1.5, PP_SEP_K = 20, PP_SEP_V = 400, PP_POS_K = 0.2, PP_STEP = 0.5, PP_E = 0.2;
  var POP_TIME = 0.16, POP_REACH = 0, POP_SIN = Math.sin(1.3), POP_COS = Math.cos(1.3);
  // (v4.6) soccer (a sport with tire: true): a player whose button has not been down for IDLE_T s tires - he sinks
  // onto bent knees over IDLE_SINK s, at most CROUCH_D px lower (about a quarter of his height: high shots go over
  // him). His lean and sway, and so his jump, stay as ever; a press stands him straight up again at once (the drawing
  // shows him springing up), so what follows - the kick, the jump, a save - is exactly what it would have been
  var IDLE_T = 12, IDLE_SINK = 3, CROUCH_D = 44;
  // (v4.6) with the arms (basketball) extra reach at take-off removed to prevent phantom air hits
  var POP_REACH_ARM = 0;
  var GETUP_DELAY = 0.3, RISE_TIME = 2;
  // (v4.9) strict grounded check: no mid-air jumps near the ground (JUMP_KEEP still buffers early presses for landing)
  var JUMP_KEEP = 0.2, GROUND_CT = 0.03;
  // standing sway: aimed this far forward so that, with gravity, the body leans as far forward as back (even sway);
  // jumps are aimed JUMP_LEAN further forward than the body
  // and never tilted more than JUMP_TILT from straight up: a player leaning a lot still really jumps (it was a dive
  // along the ground, more and more so up to about 57°, then lying down hopped straight up again)
  var LEAN0 = -0.01, JUMP_LEAN = 0.11, JUMP_TILT = 0.6, JUMP_SPIN = 0.8;
  // holding the button: after HOLD_TIRE s the raised leg tires (trembles and sinks), by HOLD_MAX s it is down and the
  // hold no longer counts (no kick, no turning in the air) until the button is let go
  var HOLD_TIRE = 1, HOLD_MAX = 5, LEG_SHAKE = 0.06;
  var BICYCLE_ANG = 2.0; // about 115°: the head is clearly below the hips
  var BOMB_TIME = 12, BIG_SCALE = 1.4, OUT_TIME = 3, OUT_BOUNCE = 0.25;
  // (v4.4) basketball: a basket from a last touch farther than the sport's farX from the end wall (the far line) is
  // worth 2 points; a dunk: a hand's touch at most DUNK_T s before the ball drops in, with the ball over the rim and no
  // farther than DUNK_X in front of it. (v4.6: a ball out behind a backboard is dropped at the centre after OUT_TIME s
  // again, as before v4.4 - no more inbounds)
  var DUNK_T = 0.8, DUNK_X = 70;
  // a ball lying still for STILL_TIME seconds with nobody touching it is dropped again in the middle (not the bomb)
  var STILL_TIME = 15, STILL_SPEED = 30;
  // the tallest a goal can be (beginner mode, a moving crossbar, a custom sport): its crossbar stays on the screen
  var GOAL_MAX = GROUND - 70;
  // a moving crossbar (v4.3.1) comes down to MOVE_GAP above the head of a player standing up (he still walks in under
  // it) and goes up to MOVE_UP times the goal's height, never higher than a player still gets to with a jump
  var MOVE_GAP = 30, MOVE_UP = 1.08;
  // weather / disasters (scheduled by the game, simulated here)
  var TOR_R = 170, TOR_TOP = 300, STUN_TIME = 5, CRATER_TIME = 5, CRATER_R = 80, CRATER_D = 55;

  // ---- sports ----
  var MAPS = [
    { id: 'soccer', name: 'Bóng đá', icon: '⚽', type: 'goal', ball: 'soccer',
      sky: ['#b9ecfb', '#e3f8fe'], ground: '#3f9a3b', ground2: '#48a843', deco: 'grass', crowd: true,
      g: 2000, gBall: 1700, jump: 1000, legSpd: 16, mu: 0.9,
      ballR: 24, ballM: 1, ballE: 0.62, ballDrag: 0.05, ballRoll: 0.7, kickE: 0.8, lift: 0.5,
      goalH: 330, goalD: 165, tire: true },
    { id: 'basket', name: 'Bóng rổ', icon: '🏀', type: 'hoop', ball: 'basket',
      sky: ['#c4f3fb', '#e9fcff'], ground: '#9c6a3d', ground2: '#a5734a', deco: 'wood', crowd: true,
      g: 1900, gBall: 1500, jump: 1080, legSpd: 15, mu: 0.95,
      ballR: 28, ballM: 1.1, ballE: 0.78, ballDrag: 0.03, ballRoll: 0.5, kickE: 0.75, lift: 1.0,
      rimH: 300, boardX: 150, rimFront: 320, gear: 'band', limb: 'arm', farX: 800 },
    { id: 'football', name: 'Bóng bầu dục', icon: '🏈', type: 'posts', ball: 'football',
      sky: ['#bdf0fb', '#e6fbff'], ground: '#55c24a', ground2: '#5fcc54', deco: 'yard', crowd: true,
      g: 2000, gBall: 1600, jump: 1000, legSpd: 17, mu: 0.9,
      ballR: 22, ballM: 0.9, ballE: 0.5, ballDrag: 0.06, ballRoll: 1.2, kickE: 0.85, lift: 0.85,
      barH: 175, postX: 125, gear: 'helmet' },
    { id: 'volley', name: 'Bóng chuyền bãi biển', icon: '🏐', type: 'volley', ball: 'volley',
      sky: ['#93def9', '#fff0c4'], ground: '#ecc97d', ground2: '#f2d390', deco: 'sand',
      g: 2000, gBall: 300, jump: 1050, legSpd: 14, mu: 0.8,
      ballR: 30, ballM: 0.6, ballE: 0.7, ballDrag: 0.55, ballRoll: 2.5, kickE: 0.7, lift: 1.0,
      netH: 230, serveY: 380, gear: 'cap' },
    { id: 'moon', name: 'Bóng đá Mặt Trăng', icon: '🌙', type: 'goal', ball: 'soccer',
      sky: ['#070b24', '#1d2a5c'], ground: '#9ba1ae', ground2: '#8a909d', deco: 'moon', dark: true,
      g: 850, gBall: 650, jump: 690, legSpd: 15, mu: 0.85,
      ballR: 24, ballM: 1, ballE: 0.7, ballDrag: 0.0, ballRoll: 0.4, kickE: 0.8, lift: 0.5,
      goalH: 330, goalD: 165, gear: 'space' },
    { id: 'ice', name: 'Sân băng', icon: '🧊', type: 'goal', ball: 'soccer',
      sky: ['#cfe8ff', '#f2f9ff'], ground: '#bfe3f5', ground2: '#a9d6ec', deco: 'ice',
      g: 2000, gBall: 1700, jump: 1000, legSpd: 16, mu: 0.12,
      ballR: 24, ballM: 1, ballE: 0.55, ballDrag: 0.02, ballRoll: 0.05, kickE: 0.8, lift: 0.4,
      goalH: 330, goalD: 165 }, // as big as on the ordinary pitch
    { id: 'giant', name: 'Bóng khổng lồ', icon: '🎈', type: 'goal', ball: 'beach',
      sky: ['#ffd9ec', '#fff6e8'], ground: '#62b84f', ground2: '#6dc35a', deco: 'grass',
      g: 2000, gBall: 1000, jump: 1050, legSpd: 15, mu: 0.9,
      ballR: 62, ballM: 0.75, ballE: 0.72, ballDrag: 0.15, ballRoll: 0.8, kickE: 0.7, lift: 0.6,
      goalH: 480, goalD: 210 }, // v4.3.2: 480 high (v4.3.1: 455; v4.3: 700, nearly up to the top of the screen) - a
      // big goal for the big ball, but still one a player keeps the ball out of with a jump (he reaches about 410-450
      // up; a ball touching the crossbar has its bottom about 350 up)
    { id: 'bomb', name: 'Bóng bom', icon: '💣', type: 'bomb', ball: 'bomb',
      sky: ['#ffd7c2', '#fff0e3'], ground: '#8d6e4f', ground2: '#977757', deco: 'dirt',
      g: 2000, gBall: 1500, jump: 1050, legSpd: 16, mu: 0.9,
      ballR: 28, ballM: 1.1, ballE: 0.55, ballDrag: 0.05, ballRoll: 0.9, kickE: 0.85, lift: 0.6 }
  ];
  var MAP_BY_ID = {};
  MAPS.forEach(function (m) { MAP_BY_ID[m.id] = m; m.music = m.id; });

  // ---- custom sports (v4.3): made in the game's editor, from one of the sports above ----
  // A definition (plain data, kept on the device and sent to the others online / kept with highlights) becomes a sport
  // like the ones above with normMap(): every value checked and brought into its range, so whatever a definition holds
  // the game plays. Extra things a custom sport can have: objects on the pitch (bars, walls, slopes, round posts,
  // bouncy mushrooms - still or moving), the players' size, 1 player a side (2-player modes), always 2 balls, a plain
  // coloured ball, the sky's decoration, which power-ups fall and how often / how long they last.
  var CUSTOM_TYPES = ['goal', 'hoop', 'posts', 'volley', 'bomb'];
  var LIMBS = ['leg', 'arm'];
  var BALL_LOOKS = ['soccer', 'basket', 'football', 'volley', 'beach', 'bomb', 'plain'];
  var DECOS = ['grass', 'wood', 'yard', 'sand', 'moon', 'ice', 'dirt', 'plain'];
  var SKY_DECOS = ['clouds', 'stars', 'beach', 'none'];
  var GEARS = ['none', 'band', 'cap', 'helmet', 'space'];
  var OBJ_KINDS = ['bar', 'round'], OBJ_MOVES = ['none', 'updown', 'leftright', 'spin'], MAX_OBJS = 12;
  // (v4.3.1) the shape of a custom sport's ball: round, or a regular polygon of SHAPE_N sides (the star: its 5 tips),
  // as much ball as a round one of the same size (the same area), lying on a side, tumbling over its corners
  var BALL_SHAPES = ['round', 'square', 'triangle', 'pentagon', 'hexagon', 'star'], SHAPE_N = { square: 4, triangle: 3, pentagon: 5, hexagon: 6, star: 5 };
  // the things of each way of scoring a sport takes from its base when the base scores another way
  var TYPE_DIMS = { goal: { goalH: 330, goalD: 165 }, hoop: { rimH: 300, boardX: 150, rimFront: 320 }, posts: { barH: 175, postX: 125 },
    volley: { netH: 230, serveY: 380 }, bomb: {} };
  // [smallest, biggest] of every number of a definition
  var LIMITS = {
    g: [300, 3500], gBall: [100, 3500], jump: [400, 1800], legSpd: [6, 30], mu: [0.02, 1.2],
    ballR: [10, 90], ballM: [0.2, 3], ballE: [0, 0.95], ballDrag: [0, 1.5], ballRoll: [0, 3], kickE: [0.3, 0.98], lift: [0.08, 1.3],
    goalH: [150, GROUND - 70], goalD: [80, 400], rimH: [150, 520], boardX: [60, 260], rimFront: [200, 520], barH: [80, 480], postX: [60, 320],
    netH: [60, 450], serveY: [20, 560], pScale: [0.6, 1.5], itemEvery: [0.3, 3], itemDur: [0.3, 3]
  };
  var OBJ_LIMITS = { x: [0, W], y: [40, GROUND], len: [20, 900], r: [4, 120], ang: [-180, 180], e: [0, 1.6], amp: [0, 400], spd: [0.1, 3], pe: [0, 1.5] };
  // (v4.3.1) an object that bounces players (pb, how much: pe): only a real hit bounces (faster than P_BOUNCE_MIN px/s
  // into it - standing or lying on it stays still), and nobody is sent off it faster than P_BOUNCE_MAX px/s (above 1 a
  // player gains speed at every bounce)
  var P_BOUNCE_MIN = 120, P_BOUNCE_MAX = 1500;
  function clampTo(v, lim, d) { v = typeof v === 'number' && isFinite(v) ? v : d; return v < lim[0] ? lim[0] : (v > lim[1] ? lim[1] : v); }
  function pick(v, list, d) { return list.indexOf(v) >= 0 ? v : d; }
  function hexCol(v, d) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d; }
  function cleanText(v, d, n) { v = typeof v === 'string' ? v.replace(/[<>]/g, '').trim().slice(0, n) : ''; return v || d; }
  function cleanObj(o) {
    o = o || {};
    var L = OBJ_LIMITS, out = { k: pick(o.k, OBJ_KINDS, 'bar') };
    out.x = clampTo(o.x, L.x, W / 2); out.y = clampTo(o.y, L.y, GROUND - 200); out.len = clampTo(o.len, L.len, 200); out.r = clampTo(o.r, L.r, 12);
    out.ang = clampTo(o.ang, L.ang, 0); out.e = clampTo(o.e, L.e, 0.6); out.col = hexCol(o.col, '#8a6a4a');
    out.mir = o.mir !== false; out.pl = o.pl !== false; out.mv = pick(o.mv, OBJ_MOVES, 'none'); out.amp = clampTo(o.amp, L.amp, 80); out.spd = clampTo(o.spd, L.spd, 1);
    out.pb = o.pb === true; out.pe = clampTo(o.pe, L.pe, 0.9); // (v4.3.1) players bounce off it, how much
    return out;
  }
  // a definition -> { def: the definition as kept (checked), map: the sport }
  function normMap(def) {
    def = def && typeof def === 'object' ? def : {};
    var base = MAP_BY_ID[def.base] && !MAP_BY_ID[def.base].custom ? MAP_BY_ID[def.base] : MAPS[0];
    var type = pick(def.type, CUSTOM_TYPES, base.type), d = {}, k;
    d.id = typeof def.id === 'string' && /^c[a-z0-9_]{1,24}$/.test(def.id) ? def.id : 'c_custom';
    d.v = 1; d.base = base.id; d.type = type;
    d.name = cleanText(def.name, 'Môn mới', 24); d.icon = cleanText(def.icon, '⭐', 8);
    d.music = MAP_BY_ID[def.music] && !MAP_BY_ID[def.music].custom ? def.music : base.id;
    d.sky0 = hexCol(def.sky0, base.sky[0]); d.sky1 = hexCol(def.sky1, base.sky[1]);
    d.ground = hexCol(def.ground, base.ground); d.ground2 = hexCol(def.ground2, base.ground2);
    d.deco = pick(def.deco, DECOS, base.deco);
    d.skyDeco = pick(def.skyDeco, SKY_DECOS, base.deco === 'moon' ? 'stars' : (base.deco === 'sand' ? 'beach' : 'clouds'));
    d.crowd = def.crowd === undefined ? !!base.crowd : !!def.crowd; d.dark = def.dark === undefined ? !!base.dark : !!def.dark;
    d.gear = pick(def.gear, GEARS, base.gear || 'none');
    d.ball = pick(def.ball, BALL_LOOKS, base.ball); d.ballCol = hexCol(def.ballCol, '#ff7a3d');
    d.shape = pick(def.shape, BALL_SHAPES, 'round');
    // (v4.4) what a press swings: the leg, or the arms - a new sport takes its base's; one kept by an older version
    // (it has v) kicks with the leg as it did
    d.limb = pick(def.limb, LIMBS, def.v ? 'leg' : (base.limb || 'leg'));
    var dims = Object.assign({}, TYPE_DIMS.goal, TYPE_DIMS.hoop, TYPE_DIMS.posts, TYPE_DIMS.volley);
    for (k in LIMITS) {
      var dv = base[k] !== undefined ? base[k] : (dims[k] !== undefined ? dims[k] : (k === 'pScale' || k === 'itemEvery' || k === 'itemDur' ? 1 : 0));
      if (base.type !== type && TYPE_DIMS[type][k] !== undefined) dv = TYPE_DIMS[type][k]; // (the base scores another way)
      d[k] = clampTo(def[k], LIMITS[k], dv);
    }
    // the ball has to fit through a hoop: the ring at least a ball and a bit wider than the board is far
    if (type === 'hoop') d.rimFront = Math.max(d.rimFront, Math.min(LIMITS.rimFront[1], d.boardX + 2 * d.ballR + 40));
    d.solo = def.solo === true; d.balls = def.balls === 2 && type !== 'bomb' ? 2 : 1;
    var allowed = itemsFor(type);
    d.items = Array.isArray(def.items) ? allowed.filter(function (x) { return def.items.indexOf(x) >= 0; }) : allowed.slice();
    d.objs = (Array.isArray(def.objs) ? def.objs : []).slice(0, MAX_OBJS).map(cleanObj);
    var m = { id: d.id, name: d.name, icon: d.icon, custom: true, def: d, base: d.base, type: type, ball: d.ball, ballCol: d.ballCol,
      sky: [d.sky0, d.sky1], ground: d.ground, ground2: d.ground2, deco: d.deco, skyDeco: d.skyDeco, crowd: d.crowd, dark: d.dark, gear: d.gear, music: d.music,
      solo: d.solo, balls: d.balls, items: d.items, objs: d.objs, shape: d.shape, limb: d.limb };
    for (k in LIMITS) m[k] = d[k];
    return m;
  }
  // ---- a custom sport as a code to send to someone (v4.3.1): typed / pasted on another device it makes the same
  // sport. "BGP1." + every value of the definition (in the order of CODE_KEYS, without the names: shorter; all of
  // them, not only what differs from the sport it starts from, so the code still makes the same sport after a game
  // update changes that sport) as UTF-8 JSON in URL-safe base64 + "." + a 6-character check: a code cut short or
  // mistyped is turned down instead of making something else. New things of a definition go at the END of these lists.
  var CODE_TAG = 'BGP1', B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var CODE_KEYS = ['base', 'type', 'name', 'icon', 'music', 'sky0', 'sky1', 'ground', 'ground2', 'deco', 'skyDeco', 'crowd', 'dark', 'gear',
    'ball', 'ballCol', 'g', 'gBall', 'jump', 'legSpd', 'mu', 'ballR', 'ballM', 'ballE', 'ballDrag', 'ballRoll', 'kickE', 'lift', 'goalH', 'goalD',
    'rimH', 'boardX', 'rimFront', 'barH', 'postX', 'netH', 'serveY', 'pScale', 'itemEvery', 'itemDur', 'solo', 'balls', 'items', 'objs', 'shape', 'limb'];
  var OBJ_CODE_KEYS = ['k', 'x', 'y', 'len', 'r', 'ang', 'e', 'col', 'mir', 'pl', 'mv', 'amp', 'spd', 'pb', 'pe'];
  var CODE_BOOLS = { crowd: 1, dark: 1, solo: 1, mir: 1, pl: 1, pb: 1 }; // (as 1 / 0)
  function utf8(s) {
    var e = encodeURIComponent(s), b = [], i;
    for (i = 0; i < e.length; i++) { if (e[i] === '%') { b.push(parseInt(e.substr(i + 1, 2), 16)); i += 2; } else b.push(e.charCodeAt(i)); }
    return b;
  }
  function fromUtf8(b) { var s = ''; for (var i = 0; i < b.length; i++) s += '%' + (b[i] < 16 ? '0' : '') + b[i].toString(16); return decodeURIComponent(s); }
  function toB64(b) {
    var s = '', i, n;
    for (i = 0; i < b.length; i += 3) {
      n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      s += B64[n >> 18 & 63] + B64[n >> 12 & 63] + (i + 1 < b.length ? B64[n >> 6 & 63] : '') + (i + 2 < b.length ? B64[n & 63] : '');
    }
    return s;
  }
  function fromB64(s) {
    var b = [], i, j, n, c;
    for (i = 0; i < s.length; i += 4) {
      n = 0;
      for (j = 0; j < 4; j++) { c = i + j < s.length ? B64.indexOf(s[i + j]) : 0; if (c < 0) throw new Error('bad code'); n = n * 64 + c; }
      b.push(n >> 16 & 255); if (i + 2 < s.length) b.push(n >> 8 & 255); if (i + 3 < s.length) b.push(n & 255);
    }
    return b;
  }
  function codeSum(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ('000000' + ((h >>> 0) % 2176782336).toString(36)).slice(-6);
  }
  function packVal(k, v) { return CODE_BOOLS[k] ? (v ? 1 : 0) : v; }
  function unpackVal(k, v) { return CODE_BOOLS[k] ? v === 1 || v === true : v; }
  function shareCode(def) {
    var d = normMap(def).def;
    var arr = CODE_KEYS.map(function (k) {
      return k === 'objs' ? d.objs.map(function (o) { return OBJ_CODE_KEYS.map(function (j) { return packVal(j, o[j]); }); }) : packVal(k, d[k]);
    });
    var data = toB64(utf8(JSON.stringify(arr)));
    return CODE_TAG + '.' + data + '.' + codeSum(data);
  }
  // a code (spaces, line breaks and words around it don't matter) -> the sport's definition (checked; id 'c_custom':
  // the one who adds it gives it its own), or null when it is not a whole, right code
  function readCode(code) {
    var m = /BGP1\.([A-Za-z0-9_-]+)\.([0-9a-z]{6})/.exec(String(code || '').replace(/\s+/g, ''));
    if (!m || codeSum(m[1]) !== m[2]) return null;
    var arr;
    try { arr = JSON.parse(fromUtf8(fromB64(m[1]))); } catch (e) { return null; }
    if (!Array.isArray(arr)) return null;
    var o = {};
    if (arr.length <= CODE_KEYS.indexOf('limb')) o.limb = 'leg'; // (a code from before v4.4: the leg, as it was)
    CODE_KEYS.forEach(function (k, i) {
      if (i >= arr.length) return;
      if (k !== 'objs') { o[k] = unpackVal(k, arr[i]); return; }
      o.objs = (Array.isArray(arr[i]) ? arr[i] : []).map(function (a) {
        var x = {};
        if (Array.isArray(a)) OBJ_CODE_KEYS.forEach(function (j, n) { if (n < a.length) x[j] = unpackVal(j, a[n]); });
        return x;
      });
    });
    return normMap(o).def;
  }

  // a custom sport becomes playable by its id (a newer definition of the same id replaces the older one)
  function registerMap(def) { var m = normMap(def); MAP_BY_ID[m.id] = m; return m; }
  function unregisterMap(id) { if (MAP_BY_ID[id] && MAP_BY_ID[id].custom) delete MAP_BY_ID[id]; }

  // random round modifiers
  var MODS = {
    twoBalls: { name: '2 quả bóng', icon: '✌️' },
    giant: { name: 'Người khổng lồ', icon: '🦍' },
    tiny: { name: 'Người tí hon', icon: '🐜' },
    trampoline: { name: 'Sàn bật nhún', icon: '🤸' },
    movingGoal: { name: 'Xà ngang di động', icon: '↕️' },
    bouncy: { name: 'Bóng siêu nảy', icon: '🟣' },
    lowGrav: { name: 'Trọng lực thấp', icon: '🪶' },
    slowmo: { name: 'Quay chậm', icon: '🐢' }
  };
  function modsFor(mapId) {
    var m = MAP_BY_ID[mapId] || MAPS[0], t = m.type, out = ['giant', 'trampoline', 'slowmo'];
    if (t !== 'hoop') out.push('tiny'); // tiny players can't reach the rim
    out.push('bouncy');
    if (t !== 'bomb' && m.balls !== 2) out.push('twoBalls');
    if (t === 'goal') out.push('movingGoal');
    if (m.custom ? m.g >= 1200 && t !== 'volley' : m.id !== 'moon' && m.id !== 'volley') out.push('lowGrav');
    return out;
  }

  // power-ups that fall from the sky
  var ITEMS = {
    kick: { name: 'Siêu sút', icon: '🔥', dur: 7 },
    shield: { name: 'Khiên chắn', icon: '🛡️', dur: 7 },
    magnet: { name: 'Nam châm', icon: '🧲', dur: 5 },
    freeze: { name: 'Đóng băng', icon: '❄️', dur: 2.5 },
    big: { name: 'Phóng to', icon: '🍄', dur: 7 }
  };
  var ITEM_LIST = ['kick', 'shield', 'magnet', 'freeze', 'big'];
  function itemsFor(type) {
    if (type === 'goal' || type === 'hoop' || type === 'posts') return ITEM_LIST;
    return ['kick', 'magnet', 'freeze', 'big'];
  }

  var DEFAULT_SETTINGS = { jump: 1, gravity: 1, bounce: 1, kick: 1, ballSize: 1, speed: 1,
    jumpDelay: 0, tapLen: 0.08, beginner: false, powerups: true, modifiers: true, bombTime: BOMB_TIME };

  function seg(x1, y1, x2, y2, r) { return boxSeg({ x1: x1, y1: y1, x2: x2, y2: y2, r: r }); }
  // (v4.5) the box round a segment with its thickness (and a pixel more): whatever is further than that from the box
  // on one side can't touch it, so it is skipped at a glance (a custom sport's many objects made the bots slow)
  function boxSeg(s) {
    var r = s.r + 1, a = s.x1 < s.x2;
    s.bx0 = (a ? s.x1 : s.x2) - r; s.bx1 = (a ? s.x2 : s.x1) + r;
    a = s.y1 < s.y2;
    s.by0 = (a ? s.y1 : s.y2) - r; s.by1 = (a ? s.y2 : s.y1) + r;
    return s;
  }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  // mapId: a sport's id, or a sport itself (normMap(def).map: a highlight or an online round of a custom sport)
  function buildArena(mapId, settings, mods) {
    var m = mapId && typeof mapId === 'object' ? mapId : (MAP_BY_ID[mapId] || MAPS[0]);
    var s = settings || DEFAULT_SETTINGS;
    mods = mods || {};
    var beg = !!s.beginner, gk = mods.lowGrav ? 0.55 : 1;
    var P = {
      g: m.g * num(s.gravity, 1) * gk, gBall: m.gBall * num(s.gravity, 1) * gk,
      jump: m.jump * num(s.jump, 1) * (mods.lowGrav ? 0.8 : 1), legSpd: m.legSpd * num(s.kick, 1), mu: m.mu,
      ballR: m.ballR * num(s.ballSize, 1) * (beg ? 1.2 : 1), ballInvM: 1 / m.ballM,
      ballE: Math.min(0.95, m.ballE * num(s.bounce, 1) * (mods.bouncy ? 1.45 : 1) * (mods.trampoline ? 1.15 : 1)),
      ballDrag: m.ballDrag, ballRoll: m.ballRoll,
      kickE: Math.min(0.98, m.kickE * (0.75 + 0.25 * num(s.kick, 1))),
      liftSin: Math.sin(m.lift), liftCos: Math.cos(m.lift),
      oval: m.ball === 'football',
      jumpDelay: Math.max(0, Math.min(0.15, num(s.jumpDelay, 0))),
      floorE: mods.trampoline ? 0.82 : 0,
      pscale: (mods.giant ? 1.3 : (mods.tiny ? 0.72 : 1)) * (m.pScale || 1),
      arm: m.limb === 'arm' // (v4.4: the press swings the arms)
    };
    var A = { map: m, type: m.type, P: P, segs: [], mods: mods, outX: -1, outE: 0, noGoal: !!mods.noGoal,
      split: !mods.noGoal && (m.type === 'volley' || m.type === 'bomb'),
      timeScale: mods.slowmo ? 0.6 : 1, shield: [null, null], wallX: 0, objs: [],
      // a custom sport with 1 player a side (only in the 2-player modes: the 4-player ones always have 4)
      solo: !!m.solo && !!s.allowSolo,
      bombTime: Math.max(3, Math.min(99, num(s.bombTime, BOMB_TIME))) };
    // power-ups: the ones this sport allows, narrowed to the ones ticked in the match setup
    var il = itemsFor(m.type);
    if (Array.isArray(s.itemList)) il = il.filter(function (k) { return s.itemList.indexOf(k) >= 0; });
    if (Array.isArray(m.items)) il = il.filter(function (k) { return m.items.indexOf(k) >= 0; }); // (a custom sport's own)
    A.itemList = il; A.items = s.powerups !== false && il.length > 0;
    // the waits between power-ups: "😐 Bình thường" not ticked in the match setup - one after another (v4.3); a custom
    // sport's own waits and how long they last
    A.itemWait = (s.itemNormal === false ? 0.15 : 1) * (m.itemEvery || 1); A.itemDur = m.itemDur || 1;
    // how far the bot extrapolates the ball's flight: longer when it falls slowly
    A.futureT = Math.min(2.2, Math.max(1.1, 1.1 * Math.sqrt(1600 / P.gBall)));
    var segs = A.segs;
    if (A.noGoal) {
      // free practice with goal/target disabled: open pitch, no scoring structures
    } else if (m.type === 'goal') {
      var gh = Math.min(GOAL_MAX, m.goalH * (beg ? 1.2 : 1));
      // the ball is never taller than half the goal: a ball size from the settings that would make it bigger is
      // quietly brought down to that (only the giant ball at its bigger sizes)
      P.ballR = Math.min(P.ballR, gh / 4);
      // a goal only counts once the whole ball is past the goal line, so the goal is always deeper than
      // the ball is wide (with room to spare), whatever ball size the settings / beginner mode give
      var gd = Math.max(m.goalD, Math.round(2 * P.ballR + 70));
      A.goalH = A.goalH0 = gh; A.goalD = gd; A.moveGoal = !!mods.movingGoal;
      if (A.moveGoal) {
        // how high it rides: lowest a little above a player's head (and never too low for the ball), highest a little
        // above the goal but no higher than the top of a player's head at the top of a jump plus a ball's radius (a
        // ball under the crossbar is always one he can get to) - only a goal already taller than that stays as it is
        var head = (BODY[HEAD][1] + BODY[HEAD][2]) * P.pscale, reach = head + P.jump * P.jump * P.pscale / (2 * P.g);
        A.goalHi = Math.min(GOAL_MAX, Math.max(gh, Math.min(gh * MOVE_UP, reach + P.ballR)));
        A.goalLo = Math.min(A.goalHi, Math.max(head + MOVE_GAP, 2 * P.ballR + 40));
      }
      var top = GROUND - (A.moveGoal ? movingGoalH(A, 0) : gh);
      A.goalTop = top;
      // crossbar slopes down towards the field so the ball never rests on it; (v4.9) no jumping off the roof / front barrier
      var rL = seg(0, top - 20, gd, top, 7), rR = seg(W, top - 20, W - gd, top, 7);
      rL.noJump = true; rR.noJump = true;
      segs.push(rL);
      segs.push(rR);
      var sh = GROUND - gh * 1.4;
      A.shield[0] = seg(gd + 16, GROUND, gd + 16, sh, 9);
      A.shield[1] = seg(W - gd - 16, GROUND, W - gd - 16, sh, 9);
    } else if (m.type === 'hoop') {
      var ry = GROUND - m.rimH + (beg ? 40 : 0), rf = m.rimFront + (beg ? 20 : 0);
      A.rimY = ry; A.boardX = m.boardX; A.rimFront = rf; A.farX = m.farX || 0;
      [0, 1].forEach(function (side) {
        var mx = side === 0 ? function (x) { return x; } : function (x) { return W - x; };
        segs.push(seg(mx(m.boardX), ry + 50, mx(m.boardX), ry - 160, 7));   // backboard
        segs.push(seg(mx(m.boardX), ry, mx(m.boardX + 12), ry, 5));         // rim joint
        segs.push(seg(mx(rf - 2), ry, mx(rf + 2), ry, 6));                  // front rim
        segs.push(seg(mx(m.boardX - 55), ry + 70, mx(m.boardX), ry + 40, 6)); // arm
        segs.push(seg(mx(m.boardX - 55), ry + 70, mx(m.boardX - 55), GROUND, 7)); // pole
        A.shield[side] = seg(mx(m.boardX + 4), ry - 14, mx(rf + 16), ry - 14, 8); // lid over the hoop
      });
      A.wallX = m.boardX + 7; // players stop at the front of the backboard: nobody behind it or standing on it
      // out of bounds behind the pole the floor hardly bounces the ball, so it can't bounce high there and drop in
      A.outX = m.boardX - 55; A.outE = OUT_BOUNCE;
    } else if (m.type === 'posts') {
      var by = GROUND - m.barH + (beg ? 40 : 0);
      A.barY = by; A.postX = m.postX;
      A.wallX = m.postX - 7; // players stop at the back of the goal post
      segs.push(seg(m.postX, GROUND, m.postX, by, 7));
      segs.push(seg(W - m.postX, GROUND, W - m.postX, by, 7));
      A.shield[0] = seg(m.postX + 20, by, m.postX + 20, by - 420, 9);
      A.shield[1] = seg(W - m.postX - 20, by, W - m.postX - 20, by - 420, 9);
    } else if (m.type === 'volley') {
      A.netTop = GROUND - m.netH + (beg ? 30 : 0);
      segs.push(seg(W / 2, GROUND, W / 2, A.netTop, 6));
    }
    // a custom sport's objects (after the goals' parts: segs[0] / [1] stay the crossbars), each one mirrored on the
    // other half too unless it says not to
    if (m.objs) m.objs.forEach(function (o) {
      for (var side = 0; side < (o.mir ? 2 : 1); side++) {
        var s0 = seg(0, 0, 0, 0, o.r);
        s0.obj = true; s0.e = o.e; s0.pl = o.pl; s0.pe = o.pl && o.pb ? o.pe : 0; s0.col = o.col; s0.vx = 0; s0.vy = 0; s0.w = 0; s0.cx = 0; s0.cy = 0;
        A.objs.push({ o: o, side: side, s: s0 });
        segs.push(s0);
      }
    });
    placeObjs(A, 0);
    // the ball's shape (once its size is final): sides, the radius of its corners, where the first corner is, how
    // hard it is to turn (per unit of mass)
    var sn = SHAPE_N[m.shape] || 0;
    P.shapeN = sn; P.shape = sn ? m.shape : 'round';
    P.shapeRc = sn ? P.ballR * Math.sqrt(2 * Math.PI / (sn * Math.sin(2 * Math.PI / sn))) : P.ballR;
    P.shapeA0 = sn % 2 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / sn; // (a side at the bottom)
    P.ballI = 0.35 * P.shapeRc * P.shapeRc;
    if (sn) P.oval = false;
    return A;
  }
  // where the objects are at world time t (moving ones go up and down / left and right / turn round, each cycle 3 s at
  // speed 1); also each one's speed, which a ball hitting it takes
  function placeObjs(A, t) {
    for (var i = 0; i < A.objs.length; i++) {
      var q = A.objs[i], o = q.o, s = q.s, dir = q.side ? -1 : 1, om = o.spd * 2 * Math.PI / 3, sn = Math.sin(om * t), cs = Math.cos(om * t);
      var cx = q.side ? W - o.x : o.x, cy = o.y, ang = (q.side ? 180 - o.ang : o.ang) * Math.PI / 180, vx = 0, vy = 0, w = 0;
      if (o.mv === 'updown') { cy -= o.amp * sn; vy = -o.amp * om * cs; }
      else if (o.mv === 'leftright') { cx += dir * o.amp * sn; vx = dir * o.amp * om * cs; }
      else if (o.mv === 'spin') { ang -= dir * om * t; w = -dir * om; }
      var hl = o.k === 'bar' ? Math.max(0, o.len / 2 - o.r) : 0, ux = Math.cos(ang) * hl, uy = -Math.sin(ang) * hl;
      s.x1 = cx - ux; s.y1 = cy - uy; s.x2 = cx + ux; s.y2 = cy + uy; s.cx = cx; s.cy = cy; s.vx = vx; s.vy = vy; s.w = -w;
      q.hl = hl; q.ux = ux; q.uy = uy; // (kept for moveObjs: a bar that doesn't turn keeps these)
      boxSeg(s);
    }
  }
  // (v4.5) the same, each step of the physics: only the moving objects (the others stay where buildArena / placeObjs
  // put them), each with the very same sums as placeObjs, and the sine and cosine of the time worked out once for an
  // object and its mirror image
  function moveObjs(A, t) {
    var o0 = null, om = 0, sn = 0, cs = 0;
    for (var i = 0; i < A.objs.length; i++) {
      var q = A.objs[i], o = q.o, s = q.s;
      if (o.mv === 'none') continue;
      var dir = q.side ? -1 : 1, cx = q.side ? W - o.x : o.x, cy = o.y, ux = q.ux, uy = q.uy;
      if (o !== o0) { o0 = o; om = o.spd * 2 * Math.PI / 3; if (o.mv !== 'spin') { sn = Math.sin(om * t); cs = Math.cos(om * t); } }
      if (o.mv === 'updown') { cy -= o.amp * sn; s.vy = -o.amp * om * cs; }
      else if (o.mv === 'leftright') { cx += dir * o.amp * sn; s.vx = dir * o.amp * om * cs; }
      else { var ang = (q.side ? 180 - o.ang : o.ang) * Math.PI / 180 - dir * om * t; ux = Math.cos(ang) * q.hl; uy = -Math.sin(ang) * q.hl; }
      s.x1 = cx - ux; s.y1 = cy - uy; s.x2 = cx + ux; s.y2 = cy + uy; s.cx = cx; s.cy = cy;
      boxSeg(s);
    }
  }

  // ---- world ----
  function makePlayer(team, role, id) {
    var p = {
      id: id, team: team, role: role, f: team === 0 ? 1 : -1, active: true,
      x: 0, y: 0, vx: 0, vy: 0, a: 0, w: 0, leg: LEG_REST, legW: 0, ls: 1, arm: false,
      phase: 0, prev: false, press: false, gT: 1, cT: 1, jumpCd: 0, jumpT: 0, jumpKeep: 0, popT: 0, downT: 0, riseT: 0, upHop: false, air: false, slide: 0,
      idleT: 0, crouch: 0, leanOnce: null, tireT: null,
      holdT: 0, blk: 0, cblk: 0,
      sc: 1, baseSc: 1, invM: 0, invI: 0, rad: new Float64Array(NS),
      sx: new Float64Array(NS), sy: new Float64Array(NS),
      ex: new Float64Array(NS), ey: new Float64Array(NS)
    };
    setScale(p, 1);
    return p;
  }
  function setScale(p, sc) {
    p.sc = sc;
    for (var j = 0; j < NS; j++) p.rad[j] = (p.arm && j >= NB ? ARM[j - NB][1] : RAD[j]) * sc;
    var m = P_MASS * sc * sc;
    p.invM = 1 / m; p.invI = 1 / (m * P_INERTIA * sc * sc);
  }

  function makeBall() {
    // outT: how long the ball has been out of play; stillT: how long it has been lying still untouched;
    // touchT: world time of each team's last touch; objT: world time of its last hit by an object of a custom sport
    return { x: W / 2, y: 200, vx: 0, vy: 0, ang: 0, spin: 0, outT: 0, stillT: 0, over: -1, lastBy: [-1, -1], touchT: [-1, -1], objT: -1,
      prevX: W / 2, prevY: 200, touchGround: false, lastTeam: -1,
      lastKind: '', lastAng: 0, lastX: 0, lastY: 0, lastPid: -1, lastAir: false, lastLeg: 0 };
  }
  function makeItem() { return { on: false, x: 0, y: 0, type: '', life: 0, landed: false }; }
  function makeFx() { return { kick: [0, 0], shield: [0, 0], freeze: [0, 0], big: [0, 0, 0, 0], magnetT: 0, magnetId: -1 }; }
  // hazards: earthquake / tornado timers, lightning craters in the ground, players stunned (burnt) by lightning
  function makeHz() { return { quakeT: 0, quakeDur: 0, rainT: 0, rainDur: 0, torT: 0, torDur: 0, torX0: 0, torX: 0, craters: [], stun: [0, 0, 0, 0] }; }

  function createWorld(mapId, settings, seed, mods) {
    var A = buildArena(mapId, settings, mods);
    var w = {
      time: 0, arena: A, settings: settings || DEFAULT_SETTINGS,
      players: [makePlayer(0, 0, 0), makePlayer(0, 1, 1), makePlayer(1, 0, 2), makePlayer(1, 1, 3)],
      balls: [makeBall()], events: [], seed: (seed >>> 0) || 12345,
      item: makeItem(), fx: makeFx(), hz: makeHz(), itemT: 6, bombT: A.bombTime,
      credit: -1, scoreBall: 0, scorePts: 1, stick: new Float64Array(6), side: new Int8Array(6)
    };
    if ((mods && mods.twoBalls) || (A.map.balls === 2 && A.type !== 'bomb')) w.balls.push(makeBall());
    w.ball = w.balls[0];
    if (A.solo) w.players[1].active = w.players[3].active = false; // (1 player a side: the second ones sit out)
    for (var i = 0; i < 4; i++) { w.players[i].arm = A.P.arm; w.players[i].baseSc = A.P.pscale; setScale(w.players[i], A.P.pscale); }
    resetRound(w, -1);
    return w;
  }

  function rand(w) {
    w.seed = (w.seed * 1664525 + 1013904223) >>> 0;
    return w.seed / 4294967296;
  }

  function placeBall(b, x, y) {
    b.x = b.prevX = x; b.y = b.prevY = y; b.vx = 0; b.vy = 0; b.spin = 0; b.outT = 0; b.stillT = 0; b.over = -1;
    b.lastBy[0] = b.lastBy[1] = -1; b.touchT[0] = b.touchT[1] = -1; b.lastTeam = -1; b.lastKind = ''; b.lastPid = -1; b.lastAir = false; b.lastLeg = 0; b.lastY = 0;
    b.objT = -1; b.touchGround = false;
  }

  // how far from the middle each of two balls starts (and comes back): American football puts both in the middle,
  // side by side at the same height
  function twoBallGap(A) { return A.type === 'posts' ? Math.round(A.P.ballR + 8) : 160; }

  function resetRound(w, serveTeam) {
    var A = w.arena, pl = w.players, i, p;
    var pos;
    if (A.type === 'hoop') pos = [300, 640];
    else if (A.type === 'volley') pos = [300, 600];
    else if (A.type === 'bomb') pos = [250, 560];
    else pos = [Math.max(215, (A.goalD || 0) + 55), 560]; // the back player stands just in front of a deep goal
    if (A.solo) pos = [Math.round((pos[0] + pos[1]) / 2), pos[1]]; // (1 a side: half way)
    // (v4.5) the right side is the mirror image of the left one: the same sway, the other way round (half a sway
    // period later: leaning back when the mate on the left leans forward...), so that with nobody pressing, or both
    // sides pressing at the same moment, both get to the ball together
    var sway = [rand(w) * 0.6, rand(w) * 0.6];
    for (i = 0; i < 4; i++) {
      p = pl[i];
      setScale(p, p.baseSc);
      var x = pos[p.role];
      p.x = p.team === 0 ? x : W - x;
      p.y = GROUND - COM_H * p.sc;
      p.vx = p.vy = 0; p.a = 0; p.w = 0;
      p.leg = p.arm ? ARM_REST : LEG_REST; p.legW = 0; p.prev = p.press = false;
      p.gT = p.cT = 0; p.jumpCd = 0; p.jumpT = 0; p.jumpKeep = 0; p.popT = 0; p.downT = 0; p.riseT = 0; p.upHop = false; p.air = false; p.slide = 0;
      p.idleT = 0; p.crouch = 0; p.leanOnce = null; p.tireT = null;
      p.holdT = 0;
      p.phase = (p.role === 0 ? 0 : 1.9) + sway[p.role] + (p.team === 0 ? 0 : Math.PI);
      if (!p.active) { p.x = -2000 - i * 300; p.y = GROUND - COM_H; }
      shapes(p);
    }
    var b0 = w.balls[0];
    if (A.type === 'volley') {
      var sx = serveTeam === 1 ? W - 560 : (serveTeam === 0 ? 560 : (rand(w) < 0.5 ? 560 : W - 560));
      // volleyball-like serves start above the server's head (v4.5: lower than before - 400 px above the sand, not 735 -
      // so a round gets going sooner)
      placeBall(b0, sx, A.map.serveY || 380);
    } else {
      placeBall(b0, W / 2, A.type === 'bomb' ? 150 : 200); // (v4.5: straight down - it drifted to one side before)
    }
    if (w.balls.length > 1) {
      var b1 = w.balls[1], gap = twoBallGap(A);
      if (A.type === 'volley') placeBall(b1, W - b0.x, b0.y);
      else if (gap < 160) { placeBall(b1, W / 2 + gap, b0.y); b1.vx = -b0.vx; b0.x = b0.prevX = W / 2 - gap; } // mirror images
      else { placeBall(b1, W / 2 + 160, 120); b0.x = b0.prevX = W / 2 - 160; }
    }
    w.item.on = false; w.itemT = (5 + rand(w) * 3) * (A.itemWait || 1);
    var fx = w.fx; fx.kick[0] = fx.kick[1] = fx.shield[0] = fx.shield[1] = fx.freeze[0] = fx.freeze[1] = 0;
    fx.big[0] = fx.big[1] = fx.big[2] = fx.big[3] = 0; fx.magnetT = 0; fx.magnetId = -1;
    w.bombT = A.bombTime; w.credit = -1; w.scoreBall = 0;
    if (w.stick) for (i = 0; i < 6; i++) { w.stick[i] = 0; w.side[i] = 0; }
    var hz = w.hz; hz.quakeT = hz.torT = hz.rainT = 0; hz.craters.length = 0; hz.stun[0] = hz.stun[1] = hz.stun[2] = hz.stun[3] = 0;
  }

  function wrap(a) {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  }

  function shapes(p) {
    var ca = Math.cos(p.a), sa = Math.sin(p.a), f = p.f, sc = p.sc, j, lx, ly;
    var cd = p.crouch > 0 ? p.crouch * CROUCH_D : 0; // (v4.6: tired - on bent knees, the foot where it was)
    for (j = 0; j < NB; j++) {
      lx = BODY[j][0] * f * sc; ly = (BODY[j][1] - COM_H) * sc;
      if (cd > 0 && j > 0) { if (j === 1) { ly -= cd * 0.55 * sc; lx += f * cd * 0.4 * sc; } else ly -= cd * sc; }
      p.sx[j] = p.x + ca * lx + sa * ly;
      p.sy[j] = p.y + sa * lx - ca * ly;
      p.ex[j] = 0; p.ey[j] = 0;
    }
    var L = p.arm ? ARM : LEG, hl = ((p.arm ? ARM_H : HIP_H) - COM_H) * sc; // (from the hip, or the arms' shoulder)
    var hx = p.x + sa * hl, hy = p.y - ca * hl;
    var sp = Math.sin(p.leg), cp = Math.cos(p.leg);
    var dx = ca * f * sp - sa * cp, dy = sa * f * sp + ca * cp;
    var tx = ca * f * cp + sa * sp, ty = sa * f * cp - ca * sp;
    for (j = 0; j < L.length; j++) {
      var s = L[j][0] * sc;
      p.sx[NB + j] = hx + dx * s; p.sy[NB + j] = hy + dy * s;
      p.ex[NB + j] = p.legW * s * tx; p.ey[NB + j] = p.legW * s * ty;
    }
    // (v4.6) tired: the leg folds like the other one - its knee by the bent knee, its foot by the planted foot
    // (nothing new touches the ground, so the lean and the sway are the same as standing); a press unfolds it
    if (cd > 0 && !p.arm) {
      var c = p.crouch, k = 1 - c;
      for (j = 0; j < L.length; j++) {
        lx = (j === 0 ? 4 + 0.45 * cd : BODY[0][0]) * f * sc; ly = ((j === 0 ? 44 - 0.55 * cd : L[j][1] + 2) - COM_H) * sc;
        p.sx[NB + j] = p.sx[NB + j] * k + (p.x + ca * lx + sa * ly) * c; p.sy[NB + j] = p.sy[NB + j] * k + (p.y + sa * lx - ca * ly) * c;
        p.ex[NB + j] *= k; p.ey[NB + j] *= k;
      }
    }
  }

  function shiftPlayer(p, dx, dy) {
    p.x += dx; p.y += dy;
    for (var j = 0; j < NS; j++) { p.sx[j] += dx; p.sy[j] += dy; }
  }

  function jump(w, p, P) {
    // a standing player jumps as if he leant JUMP_LEAN further forward: the sway is even around upright, and jumps
    // go forward as often as they did when the sway itself leant forward; a jump leans JUMP_TILT at most
    var ja = Math.abs(p.a) < 1.0 ? Math.max(-JUMP_TILT, Math.min(JUMP_TILT, p.a + p.f * JUMP_LEAN)) : p.a;
    // a jump starts from the player's own control: the spin of getting up (or of a knock) is not carried into the
    // air (v4.3: a player swinging back up from 60-90° who pressed then flew on round onto his other side)
    var maxW = p.riseT > 0 ? JUMP_SPIN * 0.5 : JUMP_SPIN;
    if (p.w > maxW) p.w = maxW; else if (p.w < -maxW) p.w = -maxW;
    var jx = Math.sin(ja), jy = -Math.cos(ja);
    // jumping while lying down hops straight up and turns the player back onto the feet
    if (jy > -0.55) { jx *= 0.35; jy = -0.95; p.w -= p.a * 3; p.riseT = RISE_TIME; } else p.riseT = 0;
    var J = P.jump * Math.sqrt(p.sc);
    p.vx = p.vx * 0.25 + jx * J * 1.05;
    p.vy = Math.min(p.vy, 0) * 0.25 + jy * J;
    p.w -= p.f * 1.0;
    p.jumpCd = 0.2; p.cT = 1; p.gT = 1; p.popT = POP_TIME; p.upHop = false;
    if (w.events) w.events.push({ t: 'jump', x: p.x, y: p.y + COM_H * p.sc, team: p.team, id: p.id });
  }

  // ---- weather / disasters ----
  // earthquake strength 0..1 (eases in and out)
  function quakeLevel(hz) {
    if (!(hz.quakeT > 0)) return 0;
    return Math.max(0, Math.min(1, (hz.quakeDur - hz.quakeT) / 0.6, hz.quakeT / 1.0));
  }
  // (v4.6) rain 0..1 (1 s to set in, 1.5 s to stop): the ground is wet - players slide when they land (like on ice,
  // a little less long) and lying bodies slide on, and a ball on the ground rolls on much longer
  var RAIN_MU = 0.6, RAIN_ROLL = 0.7, RAIN_SLIDE_DECAY = 2.2;
  function rainLevel(hz) {
    if (!(hz.rainT > 0)) return 0;
    return Math.max(0, Math.min(1, (hz.rainDur - hz.rainT) / 1.0, hz.rainT / 1.5));
  }
  var rainK = 0; // the rain level of the world being stepped (set by stepPlayers)
  function wetMu(P) { return rainK > 0 ? P.mu * (1 - RAIN_MU * rainK) : P.mu; }
  function wetRoll(P) { return rainK > 0 ? P.ballRoll * (1 - RAIN_ROLL * rainK) : P.ballRoll; }
  // how strongly the tornado grabs something at (x, y): 0..1
  function torPull(hz, x, y) {
    if (!(hz.torT > 0) || y < TOR_TOP - 260) return 0;
    var d = Math.abs(x - hz.torX), k = d < TOR_R ? 1 : 1 - (d - TOR_R) / (TOR_R * 0.5);
    if (k <= 0) return 0;
    return k * Math.max(0, Math.min(1, (hz.torDur - hz.torT) / 0.7, hz.torT / 0.7));
  }
  // lightning craters lower the ground: out[0] = extra depth below GROUND, out[1] = its slope d(depth)/dx
  function craterDepth(c) { return c.d * Math.min(1, c.t / 1.0); } // fills back up during the last second
  function groundAt(craters, x, out) {
    out[0] = 0; out[1] = 0;
    for (var i = 0; i < craters.length; i++) {
      var c = craters[i], dx = x - c.x;
      if (dx <= -c.r || dx >= c.r) continue;
      var k = craterDepth(c), q = dx / c.r;
      out[0] += k * (1 - q * q); out[1] += -2 * k * q / c.r;
    }
    return out;
  }
  function startQuake(w, dur) { w.hz.quakeT = w.hz.quakeDur = dur; }
  function startRain(w, dur) { w.hz.rainT = w.hz.rainDur = dur; }
  function startTornado(w, x, dur) { var hz = w.hz; hz.torT = hz.torDur = dur; hz.torX0 = hz.torX = x; }
  // a lightning bolt coming down at x hits the highest thing in its path: a ball, a player or the ground
  function strike(w, x) {
    var A = w.arena, hz = w.hz, R = A.P.ballR, top = GROUND, hit = { kind: 'ground', id: -1, x: x, y: GROUND }, i, j;
    for (i = 0; i < w.balls.length; i++) {
      var b = w.balls[i];
      if (Math.abs(b.x - x) < R + 34 && b.y - R < top) { top = b.y - R; hit = { kind: 'ball', id: i, x: b.x, y: top }; }
    }
    for (i = 0; i < 4; i++) {
      var p = w.players[i];
      if (!p.active) continue;
      for (j = 0; j < NS; j++) {
        if (Math.abs(p.sx[j] - x) < p.rad[j] + 30 && p.sy[j] - p.rad[j] < top) { top = p.sy[j] - p.rad[j]; hit = { kind: 'player', id: i, x: p.sx[j], y: top }; }
      }
    }
    if (hit.kind === 'ground') {
      if (hz.craters.length >= 3) hz.craters.shift();
      hz.craters.push({ x: x, r: CRATER_R, d: CRATER_D, t: CRATER_TIME });
    } else if (hit.kind === 'player') {
      var q = w.players[hit.id];
      hz.stun[hit.id] = STUN_TIME;
      q.vy = Math.min(q.vy, 0) - 380; q.w += (rand(w) - 0.5) * 12;
    } else {
      var bb = w.balls[hit.id];
      bb.vy = -650; bb.vx *= 0.3; bb.spin = 30;
    }
    if (w.events) w.events.push({ t: 'strike', kind: hit.kind, id: hit.id, x: hit.x, y: hit.y });
    return hit;
  }

  // (v4.6) tiring standing still: how long the button has been up, how far down he is (0-1 of CROUCH_D)
  function idleTire(p, press, dt) {
    if (p.tireT !== null && p.tireT < 0) { p.idleT = 0; p.crouch = 0; return; }
    var wait = (p.tireT !== null && p.tireT >= 0) ? p.tireT : IDLE_T;
    p.idleT = press ? 0 : p.idleT + dt;
    var k = Math.max(0, Math.min(1, (p.idleT - wait) / IDLE_SINK));
    p.crouch = k * k * (3 - 2 * k); // (a press: 0 at once)
  }
  // press: the button is down
  function control(w, p, press, P, dt) {
    var f = p.f;
    var grounded = p.cT < GROUND_CT;
    var canJump = grounded;
    if (p.jumpCd > 0) p.jumpCd -= dt;
    if (p.popT > 0) p.popT -= dt;
    if (p.riseT > 0) p.riseT -= dt;
    p.holdT = press ? p.holdT + dt : 0;
    if (w.arena.map.tire === true) idleTire(p, press, dt);
    var edge = press && !p.prev;
    var act = press && p.holdT < HOLD_MAX; // the press counts (kick, jump, turning in the air)
    // every press jumps once truly on the ground; early presses (or during upHop) wait up to JUMP_KEEP s for landing
    // (v4.9: never jump in mid-air while merely near the ground, including bots)
    if (edge) p.jumpKeep = JUMP_KEEP; else if (p.jumpKeep > 0 && !(p.upHop && !grounded)) p.jumpKeep -= dt;
    if (grounded && !(p.upHop && p.vy < -100)) p.upHop = false;
    if (p.jumpKeep > 0 && canJump && p.jumpCd <= 0 && p.jumpT <= 0) {
      p.jumpKeep = 0;
      if (P.jumpDelay > 0) p.jumpT = P.jumpDelay; else jump(w, p, P);
    }
    if (p.jumpT > 0) {
      p.jumpT -= dt;
      if (p.jumpT <= 0) jump(w, p, P);
    }
    p.prev = press; p.press = act;
    // a held leg tires after HOLD_TIRE s: it trembles and sinks, and is back down at HOLD_MAX s
    var tire = act && p.holdT > HOLD_TIRE ? Math.min(1, (p.holdT - HOLD_TIRE) / (HOLD_MAX - HOLD_TIRE)) : 0;
    var rest = p.arm ? armRest(w, p) : LEG_REST, up = p.arm ? ARM_UP : LEG_KICK;
    var tgt = act ? up - (up - rest) * tire * tire * (3 - 2 * tire) + LEG_SHAKE * tire * Math.sin(w.time * 45) : rest;
    var lw = (tgt - p.leg) * 30, ls = P.legSpd;
    if (lw > ls) lw = ls; else if (lw < -ls) lw = -ls;
    p.legW = lw;
    // the sway is even: as far forward as back around upright (the jump still leans forward, see jump())
    // in Training Ground, leanOnce applies a custom initial lean direction & angle for the first half-cycle only
    var sway;
    if (p.leanOnce) {
      var lu = (w.time - p.leanOnce.t0) * 2.1;
      if (lu < Math.PI) sway = p.leanOnce.dir * p.leanOnce.amp * Math.sin(lu);
      else { p.leanOnce = null; sway = 0.2 * Math.sin(w.time * 2.1 + p.phase); }
    } else {
      sway = 0.2 * Math.sin(w.time * 2.1 + p.phase);
    }
    var target = f * LEAN0 + sway;
    var qk = quakeLevel(w.hz);
    if (qk > 0) target += qk * 0.45 * Math.sin(w.time * 10 + p.phase * 3); // earthquake: everybody wobbles
    var err = wrap(target - p.a);
    p.anchor = false;
    if (p.gT < 0.07 && Math.abs(p.a) < 1.0) {
      // standing: rotate around the planted foot (inverted pendulum), so the feet don't slide
      // (swinging back up fast after a big lean: more damping, so he doesn't swing on far over to the other side)
      var kd = 6 + 5 * Math.max(0, Math.min(1, (Math.abs(p.w) - 2) / 1.5));
      var dw = (55 * err - kd * p.w) * dt;
      var rfx = p.sx[0] - p.x, rfy = p.sy[0] + p.rad[0] - p.y;
      p.w += dw; p.vx += dw * rfy; p.vy -= dw * rfx;
      if (Math.abs(p.a) > 0.45 && p.w * p.a < -1.0 && !p.upHop && p.jumpCd <= 0 && p.jumpT <= 0 && !p.air && P.floorE === 0 && w.hz.stun[p.id] <= 0 && !(w.hz.torT > 0) && !w.hz.craters.length) {
        p.vx += p.w * p.w * rfx * dt;
        p.vy += p.w * p.w * rfy * dt;
        p.anchor = true;
      }
      // the planted foot grips the ground; on slippery maps it keeps the speed it landed with
      // (v4.6: in the rain too, for a shorter while)
      var wmu = wetMu(P);
      if (p.air) { p.slide = wmu < 0.5 ? p.vx : 0; p.air = false; }
      var vfx = p.vx - p.w * rfy - p.slide;
      p.vx -= vfx * Math.min(1, 25 * dt * Math.max(P.mu, 0.6));
      p.slide -= p.slide * (P.mu < 0.5 ? 0.9 : RAIN_SLIDE_DECAY) * dt;
      p.downT = 0;
      if (Math.abs(p.a) < 0.35) p.riseT = 0; // back on the feet (a foot dragging during the hop doesn't count)
    } else if (grounded) {
      p.air = true;
      p.w += ((Math.abs(p.a) > 1.1 ? 40 : 55) * err - 6 * p.w) * dt;
      if (Math.abs(p.a) > 0.75) {
        p.downT += dt;
        // lying: if the righting torque lifts the player off the ground, keep steering upright
        if (Math.abs(p.a) > 1.2) p.riseT = RISE_TIME;
        if (p.downT > GETUP_DELAY && !(p.jumpT > 0)) { // (not with a jump of his on its way: that gets him up)
          // lying (even upside down): hop up toward the fallen feet's x, spinning just enough to come down on the feet
          p.vy = -P.jump * 0.6;
          var hopT = Math.max(0.25, (1.2 * P.jump) / Math.max(100, P.g));
          p.vx = Math.max(-280, Math.min(280, (p.sx[0] - p.x) / hopT));
          p.w = Math.max(-12, Math.min(12, err * 5));
          p.downT = 0; p.cT = p.gT = 1; p.riseT = RISE_TIME; p.upHop = true;
        }
      } else p.downT = 0;
    } else if (p.riseT > 0) {
      // getting up: settle upright before landing - even with the button held (v4.3: holding used to turn a player
      // getting up from 60-90° right over onto his other side)
      p.air = true;
      p.w += (60 * err - 11 * p.w) * dt;
    } else if (act && !p.arm) {
      p.air = true;
      p.w -= f * 12 * dt; // holding in the air rotates backwards -> bicycle kicks (arms up: he stays upright)
    } else {
      p.air = true;
      p.w += (9 * err - 1.8 * p.w) * dt;
    }
    if (p.w > 16) p.w = 16; else if (p.w < -16) p.w = -16;
  }

  function hitStatic(p, j, nx, ny, pen, e, mu, vt0, vmin, noJump) {
    var r = p.rad[j];
    var cx = p.sx[j] - nx * r, cy = p.sy[j] - ny * r;
    var rx = cx - p.x, ry = cy - p.y;
    var vx = p.vx - p.w * ry + p.ex[j], vy = p.vy + p.w * rx + p.ey[j];
    var vn = vx * nx + vy * ny;
    // (a bouncy object: only a real hit bounces, and never off faster than P_BOUNCE_MAX)
    if (vmin && e > 0) e = -vn > vmin ? Math.min(e, P_BOUNCE_MAX / -vn) : 0;
    if (vn < 0) {
      var rn = rx * ny - ry * nx;
      var jn = -(1 + e) * vn / (p.invM + rn * rn * p.invI);
      p.vx += jn * nx * p.invM; p.vy += jn * ny * p.invM; p.w += rn * jn * p.invI;
      var tx = -ny, ty = nx;
      vx = p.vx - p.w * ry + p.ex[j]; vy = p.vy + p.w * rx + p.ey[j];
      var vt = vx * tx + vy * ty - vt0;
      var rt = rx * ty - ry * tx;
      var jt = -vt / (p.invM + rt * rt * p.invI);
      var lim = mu * jn;
      if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
      p.vx += jt * tx * p.invM; p.vy += jt * ty * p.invM; p.w += rt * jt * p.invI;
    }
    shiftPlayer(p, nx * pen * 0.7, ny * pen * 0.7);
    if (nx > 0.6) p.blk |= 1; else if (nx < -0.6) p.blk |= 2; // a wall / post on his left (1) or right (2),
    if (ny < -0.6) p.blk |= 4; // the ground (or a crossbar) under him (4)
    if (nx > 0.35) p.cblk |= 1; else if (nx < -0.35) p.cblk |= 2;
    if (ny < -0.35) p.cblk |= 4;
    if (ny < -0.6 && !vmin && !noJump) { p.cT = 0; if (j === 0 || (j === NS - 1 && !p.arm)) p.gT = 0; }
  }

  function closest(s, px, py, out) {
    var dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    var l2 = dx * dx + dy * dy;
    var t = l2 > 0 ? ((px - s.x1) * dx + (py - s.y1) * dy) / l2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    out[0] = s.x1 + dx * t; out[1] = s.y1 + dy * t;
  }
  var tmp2 = [0, 0];

  // (v4.5) the segments near the player, in order: only these are looked at for each of his parts
  var nearK = [];
  var tmpG = [0, 0];
  function playerStatic(A, p, craters) {
    var P = A.P, mu = wetMu(P), segs = A.segs, j, k, q, s, reach = 115 * p.sc, nn = 0, px = p.x, py = p.y;
    for (k = 0; k < segs.length; k++) {
      s = segs[k];
      if (s.pl === false || px < s.bx0 - reach || px > s.bx1 + reach || py < s.by0 - reach || py > s.by1 + reach) continue;
      closest(s, px, py, tmp2);
      var ddx = px - tmp2[0], ddy = py - tmp2[1], lim = reach + s.r;
      if (ddx * ddx + ddy * ddy < lim * lim) nearK[nn++] = k;
    }
    // net games: each side stays in its own half
    var half = A.split ? W / 2 - 8 : -1;
    // trampoline floor: hard landings bounce
    var fe = P.floorE > 0 && p.vy > 250 ? P.floorE : 0;
    for (j = 0; j < NS; j++) {
      var r = p.rad[j], x = p.sx[j], y = p.sy[j];
      if (half > 0) {
        if (p.team === 0 && x + r > half) hitStatic(p, j, -1, 0, x + r - half, 0, 0.3, 0);
        else if (p.team === 1 && x - r < W - half) hitStatic(p, j, 1, 0, W - half - (x - r), 0, 0.3, 0);
        x = p.sx[j]; y = p.sy[j];
      }
      var gy = GROUND, gnx = 0, gny = -1, gk = 1;
      if (craters.length) {
        groundAt(craters, x, tmpG);
        if (tmpG[0] > 0) { gy += tmpG[0]; gk = 1 / Math.sqrt(1 + tmpG[1] * tmpG[1]); gnx = tmpG[1] * gk; gny = -gk; }
      }
      if (y + r > gy) {
        // the planted foot of a standing player grips (relative to its landing slide)
        if (j === 0 && p.a < 1 && p.a > -1) hitStatic(p, j, gnx, gny, (y + r - gy) * gk, fe, mu > 0.9 ? mu : 0.9, -p.slide);
        else hitStatic(p, j, gnx, gny, (y + r - gy) * gk, fe, mu, 0);
      }
      var wl = A.wallX, wr = W - A.wallX;
      if (p.sx[j] - r < wl) hitStatic(p, j, 1, 0, wl - (p.sx[j] - r), 0, 0.3, 0);
      else if (p.sx[j] + r > wr) hitStatic(p, j, -1, 0, p.sx[j] + r - wr, 0, 0.3, 0);
      if (A.type === 'goal') offRoof(A, p, j, r);
      for (q = 0; q < nn; q++) {
        s = segs[nearK[q]];
        x = p.sx[j]; y = p.sy[j];
        if (x < s.bx0 - r || x > s.bx1 + r || y < s.by0 - r || y > s.by1 + r) continue;
        closest(s, x, y, tmp2);
        var dx = p.sx[j] - tmp2[0], dy = p.sy[j] - tmp2[1], rr = r + s.r;
        var d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 1e-9) {
          var d = Math.sqrt(d2);
          if (s.pe > 0) hitStatic(p, j, dx / d, dy / d, rr - d, s.pe, 0.6, 0, P_BOUNCE_MIN, s.noJump); // (an object that bounces players)
          else hitStatic(p, j, dx / d, dy / d, rr - d, 0, 0.6, 0, 0, s.noJump);
        }
      }
    }
  }

  // nobody stands on a goal: above the crossbar (the sloping roof) an invisible wall goes up from the front of the
  // goal and pushes anyone there back out onto the pitch; under the roof (inside the goal) is still allowed
  function offRoof(A, p, j, r) {
    var gd = A.goalD, x = p.sx[j], y = p.sy[j], s, t;
    if (x - r < gd) {
      s = A.segs[0]; t = x <= 0 ? 0 : (x >= gd ? 1 : x / gd);
      if (y < s.y1 + (s.y2 - s.y1) * t) hitStatic(p, j, 1, 0, gd - (x - r), 0, 0.3, 0);
    } else if (x + r > W - gd) {
      s = A.segs[1]; t = x >= W ? 0 : (x <= W - gd ? 1 : (W - x) / gd);
      if (y < s.y1 + (s.y2 - s.y1) * t) hitStatic(p, j, -1, 0, x + r - (W - gd), 0, 0.3, 0);
    }
  }

  // can p not be pushed along (nx, ny)? (a wall / post that way, or the ground under him when pushed down)
  function blocked(p, nx, ny) { return (nx < -0.3 && (p.cblk & 1)) || (nx > 0.3 && (p.cblk & 2)) || (ny > 0.15 && (p.cblk & 4)); }
  // A and B move apart along (nx, ny) by dv more (A one way, B the other; shA / shB: how it is shared). Team-mates are
  // only pushed sideways, and the one in front is never sent off faster: first whoever runs into the other is slowed
  // down, then the one behind steps back (the one in front moves only when the one behind can't, and only on the
  // ground), so a team-mate can't launch another
  function separate(A, B, nx, ny, dv, shA, shB, mates) {
    if (!mates) { A.vx -= nx * dv * shA; A.vy -= ny * dv * shA; B.vx += nx * dv * shB; B.vy += ny * dv * shB; return; }
    var brA = shA > 0 ? shA : (nx * A.f < 0 ? 0.5 : 0), brB = shB > 0 ? shB : (nx * B.f > 0 ? 0.5 : 0);
    var a = brA > 0 ? Math.min(dv * brA, Math.max(0, A.vx * nx)) : 0, b = brB > 0 ? Math.min(dv * brB, Math.max(0, -B.vx * nx)) : 0;
    if (a + b > dv) { var sBr = dv / (a + b); a *= sBr; b *= sBr; }
    var rest = dv - a - b;
    if (rest > 0) {
      var backA = nx * A.f > 0; // B is in front of A: A is the one behind
      var shBk = backA ? shA : shB, fr = backA ? B : A, shFr = backA ? shB : shA;
      var toBk = shBk > 0 ? rest : 0, toFr = shBk > 0 ? 0 : (shFr > 0 && ((fr.blk & 4) || blocked(backA ? A : B, -nx, 0)) ? rest : 0);
      if (backA) { a += toBk; b += toFr; } else { b += toBk; a += toFr; }
    }
    A.vx -= nx * a; B.vx += nx * b;
  }
  // Two players bump into each other (every part of them, legs and arms too). All the parts touching are taken together
  // as one contact (one push for the pair, not one per touching part). Continuous scaled capsules close every gap
  // along legs, torso, and swinging limbs so players at any scale or speed never phase through each other.
  // zero-alloc closest points between segments (ax1,ay1)-(ax2,ay2) and (bx1,by1)-(bx2,by2)
  var tmpSS = [0, 0, 0, 0];
  function segSegClosest(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2, out) {
    var d1x = ax2 - ax1, d1y = ay2 - ay1, d2x = bx2 - bx1, d2y = by2 - by1;
    var rx = ax1 - bx1, ry = ay1 - by1;
    var a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
    var s, t;
    if (a <= 1e-9 && e <= 1e-9) { s = t = 0; }
    else if (a <= 1e-9) { s = 0; t = Math.max(0, Math.min(1, f / e)); }
    else {
      var c = d1x * rx + d1y * ry;
      if (e <= 1e-9) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else {
        var b = d1x * d2x + d1y * d2y, denom = a * e - b * b;
        s = denom > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
        else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
      }
    }
    out[0] = ax1 + d1x * s; out[1] = ay1 + d1y * s;
    out[2] = bx1 + d2x * t; out[3] = by1 + d2y * t;
  }
  var SEG_LEG = [[0, 1, 9], [1, 2, 9], [2, 5, 14], [2, 6, 8], [6, 7, 8]];
  var SEG_ARM = [[0, 1, 9], [1, 2, 9], [2, 5, 14], [4, 6, 9], [6, 7, 9]];
  var FAST_PTS = [0, 2, 5, 7];
  function playerPlayer(w, k, A, B, part, fast) {
    var dx = B.x - A.x, dy = B.y - A.y, lim = 115 * (A.sc + B.sc);
    if (dx * dx + dy * dy > lim * lim) { w.stick[k] = 0; w.side[k] = 0; return; }
    var mates = A.team === B.team, touch = false;
    var symTie = mates ? ((A.team === 0 ? 1 : -1) * (A.role < B.role ? 1 : -1)) : (A.team === 0 ? 1 : -1);
    var prevDx = (B.x - B.vx * DT) - (A.x - A.vx * DT);
    var sdx = Math.abs(dx) > 0.5 ? dx : (Math.abs(prevDx) > 0.5 ? prevDx : 0);
    var dirNow = sdx !== 0 ? (sdx > 0 ? 1 : -1) : ((A.vx - B.vx) > 1 ? -1 : ((A.vx - B.vx) < -1 ? 1 : symTie));
    var side = w.side[k] ? w.side[k] : dirNow;
    var snx = 0, sny = 0, sum = 0, csnx = 0, csny = 0, csum = 0, deepest = 0, deepCore = 0, dnx = 0, dny = 0, cdnx = 0, cdny = 0, pcx = 0, pcy = 0, ia = 0, jb = 0, onA = false, onB = false, i, j;
    if (fast) {
      for (var fi = 0; fi < 4; fi++) {
        i = FAST_PTS[fi];
        for (var fj = 0; fj < 4; fj++) {
          j = FAST_PTS[fj];
          var fnx = B.sx[j] - A.sx[i], fny = B.sy[j] - A.sy[i], frr = A.rad[i] + B.rad[j] + 4;
          var fd2 = fnx * fnx + fny * fny, frt = frr + STICK_GAP;
          if (fd2 >= frt * frt) continue;
          touch = true;
          if (fd2 >= frr * frr) continue;
          var fd, fpen;
          if (fd2 < 1e-9) { fd = 0; if (!mates && Math.abs(dy) > 2) { fnx = 0; fny = dy > 0 ? 1 : -1; } else { fnx = side; fny = 0; } }
          else { fd = Math.sqrt(fd2); fnx /= fd; fny /= fd; }
          fpen = frr - fd;
          snx += fnx * fpen; sny += fny * fpen; sum += fpen;
          pcx += (A.sx[i] + fnx * A.rad[i]) * fpen; pcy += (A.sy[i] + fny * A.rad[i]) * fpen;
          if (fpen > deepest) { deepest = fpen; ia = i; jb = j; dnx = fnx; dny = fny; }
          if (i < NB && j < NB) {
            csnx += fnx * fpen; csny += fny * fpen; csum += fpen;
            if (fpen > deepCore) { deepCore = fpen; cdnx = fnx; cdny = fny; }
          }
          if (fny > 0.6) onA = true; else if (fny < -0.6) onB = true;
        }
      }
    } else {
      for (i = 0; i < NS; i++) {
        for (j = 0; j < NS; j++) {
          var nx = B.sx[j] - A.sx[i], ny = B.sy[j] - A.sy[i], rr = A.rad[i] + B.rad[j];
          var d2 = nx * nx + ny * ny, rt = rr + STICK_GAP;
          if (d2 >= rt * rt) continue;
          touch = true; // (pressed against each other counts as touching, even with no overlap left)
          if (d2 >= rr * rr) continue;
          var d, pen;
          if (d2 < 1e-9) {
            d = 0;
            if (!mates && Math.abs(dy) > 2) { nx = 0; ny = dy > 0 ? 1 : -1; }
            else { nx = side; ny = 0; }
          } else {
            d = Math.sqrt(d2); nx /= d; ny /= d;
          }
          pen = rr - d;
          snx += nx * pen; sny += ny * pen; sum += pen;
          pcx += (A.sx[i] + nx * A.rad[i]) * pen; pcy += (A.sy[i] + ny * A.rad[i]) * pen;
          if (pen > deepest) { deepest = pen; ia = i; jb = j; dnx = nx; dny = ny; }
          if (i < NB && j < NB) {
            csnx += nx * pen; csny += ny * pen; csum += pen;
            if (pen > deepCore) { deepCore = pen; cdnx = nx; cdny = ny; }
          }
          if (ny > 0.6) onA = true; else if (ny < -0.6) onB = true;
        }
      }
    }
    // continuous body & limb capsules scaled by each player's own size A.sc / B.sc (skipped in fast bot lookahead)
    var capLim = 95 * (A.sc + B.sc);
    if (!fast && Math.abs(dx) < capLim && Math.abs(dy) < 105 * (A.sc + B.sc)) {
      var segsA = A.arm ? SEG_ARM : SEG_LEG, segsB = B.arm ? SEG_ARM : SEG_LEG;
      for (i = 0; i < 5; i++) {
        var sa = segsA[i], a1 = sa[0], a2 = sa[1], ra = sa[2] * A.sc;
        var ax1 = A.sx[a1], ay1 = A.sy[a1], ax2 = A.sx[a2], ay2 = A.sy[a2];
        var abx0 = ax1 < ax2 ? ax1 : ax2, abx1 = ax1 > ax2 ? ax1 : ax2;
        var aby0 = ay1 < ay2 ? ay1 : ay2, aby1 = ay1 > ay2 ? ay1 : ay2;
        for (j = 0; j < 5; j++) {
          var sb = segsB[j], b1 = sb[0], b2 = sb[1], rb = sb[2] * B.sc, cr = ra + rb;
          var bx1 = B.sx[b1], by1 = B.sy[b1], bx2 = B.sx[b2], by2 = B.sy[b2];
          if ((bx1 < bx2 ? bx2 : bx1) + cr < abx0 || (bx1 < bx2 ? bx1 : bx2) - cr > abx1) continue;
          if ((by1 < by2 ? by2 : by1) + cr < aby0 || (by1 < by2 ? by1 : by2) - cr > aby1) continue;
          segSegClosest(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2, tmpSS);
          var cnx0 = tmpSS[2] - tmpSS[0], cny0 = tmpSS[3] - tmpSS[1], cd2 = cnx0 * cnx0 + cny0 * cny0;
          if (cd2 >= cr * cr) continue;
          touch = true;
          var cd, cpen;
          if (cd2 < 1e-9) {
            cd = 0;
            if (!mates && Math.abs(dy) > 2) { cnx0 = 0; cny0 = dy > 0 ? 1 : -1; }
            else { cnx0 = side; cny0 = 0; }
          } else {
            cd = Math.sqrt(cd2); cnx0 /= cd; cny0 /= cd;
          }
          cpen = cr - cd;
          snx += cnx0 * cpen; sny += cny0 * cpen; sum += cpen;
          pcx += (tmpSS[0] + cnx0 * ra) * cpen; pcy += (tmpSS[1] + cny0 * ra) * cpen;
          if (cpen > deepest) { deepest = cpen; ia = a1; jb = b1; dnx = cnx0; dny = cny0; }
          if (i < 3 && j < 3) {
            csnx += cnx0 * cpen; csny += cny0 * cpen; csum += cpen;
            if (cpen > deepCore) { deepCore = cpen; cdnx = cnx0; cdny = cny0; }
          }
          if (cny0 > 0.6) onA = true; else if (cny0 < -0.6) onB = true;
        }
      }
    }
    if (sum > 0) {
      var msc = Math.min(A.sc, B.sc);
      // when core hitboxes (head/torso/hips) overlap, prioritize core normals so extended legs can't pull tilted bodies into each other
      var unx = csum > 0 ? csnx : snx, uny = csum > 0 ? csny : sny, usum = csum > 0 ? csum : sum;
      var uLen = Math.sqrt(unx * unx + uny * uny);
      var loA = A.cblk & 4, loB = B.cblk & 4;
      if (!loA) for (i = 0; i < NS; i++) if (A.sy[i] + A.rad[i] >= GROUND - 2 * A.sc) { loA = 4; break; }
      if (!loB) for (i = 0; i < NS; i++) if (B.sy[i] + B.rad[i] >= GROUND - 2 * B.sc) { loB = 4; break; }
      var dxSign = dx > 0 ? 1 : (dx < 0 ? -1 : 0), comClear = !loA && !loB && Math.abs(dx) > 48 * msc;
      if (!w.side[k] && uLen > 0.25 * usum && Math.abs(unx) > 0.25 * uLen && !(comClear && dxSign * unx < 0)) side = unx > 0 ? 1 : -1;
      else if (deepCore > 2.5 * msc && csum > 0 && unx * side < -0.25 * csum && !(comClear && dxSign * unx < 0)) side = unx > 0 ? 1 : -1;
      else if (comClear && dxSign !== side && (uLen < 0.25 * usum || unx * dxSign >= -0.1 * uLen)) { side = dxSign; if (deepCore < 2 * msc) w.side[k] = side; }
      else if (deepCore < 2 * msc && uLen > 0.25 * usum && unx * side < -0.35 * uLen && dx * side < -16 * msc) { side = unx > 0 ? 1 : -1; w.side[k] = side; }
      // also check ground proximity directly in case this pass runs before playerStatic saw a 0.5px floor drop
      // straddling from above (one player's legs spread around a grounded player's head/body) or landing directly on top
      var straddleA = !!loB && dy > 30 * msc && (A.vy > -180 || deepCore > 3 * msc) && (ia >= NB || jb >= NB) && Math.abs(unx) < 0.78 * usum;
      var straddleB = !!loA && dy < -30 * msc && (B.vy > -180 || deepCore > 3 * msc) && (ia >= NB || jb >= NB) && Math.abs(unx) < 0.78 * usum;
      var up0 = uny >= 0 ? A : B, lo0 = uny >= 0 ? B : A;
      var upD = Math.abs(dy) > 25 * msc ? (dy > 0 ? A : B) : up0, loD = upD === A ? B : A;
      var lo0Grounded = loD === A ? !!loA : !!loB;
      // avoid false mateVert during parallel mid-air flips (jumpFront) where neither player is grounded and neither is falling fast onto lower
      var mateDrop = !lo0Grounded && Math.abs(dy) > 25 * msc && upD.vy > -80 && (upD.vy - loD.vy) > 220 && !(A.vy < -150 && B.vy < -150) && deepCore > 3 * msc;
      var vertAllowed = lo0Grounded || mateDrop;
      var mateVert = mates && (straddleA || straddleB || (vertAllowed && (Math.abs(uny) > 0.25 * usum || mateDrop) && (Math.abs(dy) > 12 * msc || deepCore > 3.5 * msc)));
      var cnx, cny;
      if (mates && !mateVert) { cnx = side; cny = 0; }
      else if (mates && mateVert) {
        var upM = straddleA ? A : (straddleB ? B : (Math.abs(dy) > 25 * msc ? upD : up0)), loM = upM === A ? B : A;
        if (straddleA || straddleB) {
          cnx = (unx / usum) * 0.4 + side * 0.2;
          cny = upM === A ? 0.9 : -0.9;
        } else {
          cnx = unx / usum + side * (1 - uLen / usum) * 0.45;
          cny = uny / usum;
          // when lower teammate is on ground or upper is dropping onto lower, always bias upward (-y on upM)
          var needSign = upM === A ? 1 : -1;
          if (((loM === A ? loA : loB) || mateDrop) && cny * needSign < 0.35) cny = needSign * 0.55;
        }
        var mcl = Math.sqrt(cnx * cnx + cny * cny);
        if (mcl > 1e-6) { cnx /= mcl; cny /= mcl; } else { cnx = side; cny = 0; }
      } else {
        var hook = 1 - uLen / usum;
        if (uLen < 1e-6) { cnx = side; cny = 0; }
        else if (straddleA || straddleB) {
          cnx = (unx / usum) * 0.4 + side * 0.2;
          cny = straddleA ? 0.9 : -0.9;
          var scl = Math.sqrt(cnx * cnx + cny * cny);
          if (scl > 1e-6) { cnx /= scl; cny /= scl; } else { cnx = side; cny = 0; }
        } else {
          cnx = unx / usum + side * hook; cny = uny / usum;
          var cl = Math.sqrt(cnx * cnx + cny * cny);
          if (cl > 1e-6) { cnx /= cl; cny /= cl; } else { cnx = side; cny = 0; }
        }
        // never push grounded player downward or flip normal into grounded player when upper opponent is above
        if (loA && B.y < A.y - 25 * msc && cny > 0.05) {
          cny = straddleB ? -0.7 : 0;
          if (Math.abs(cnx) < 0.2) cnx = side;
          var clA = Math.sqrt(cnx * cnx + cny * cny); cnx /= clA; cny /= clA;
        } else if (loB && A.y < B.y - 25 * msc && cny < -0.05) {
          cny = straddleA ? 0.7 : 0;
          if (Math.abs(cnx) < 0.2) cnx = side;
          var clB = Math.sqrt(cnx * cnx + cny * cny); cnx /= clB; cny /= clB;
        }
        // if deep core overlap opposes multi-contact summed normal, use deepest core normal (clamped safely for ground)
        if (!straddleA && !straddleB && deepCore > 5 * msc && cnx * cdnx + cny * cdny < -0.15) {
          cnx = cdnx; cny = cdny;
          if (loA && B.y < A.y - 25 * msc && cny > 0) { cny = 0; cnx = cdnx >= 0 ? 1 : -1; }
          if (loB && A.y < B.y - 25 * msc && cny < 0) { cny = 0; cnx = cdnx >= 0 ? 1 : -1; }
        }
      }
      // chain-propagate static wall/floor blocking per axis so corner-pinned players slide along free axes instead of locking 50/50 into walls/floor
      var blkAx = (cnx > 0.25 && (A.cblk & 1)) || (cnx < -0.25 && (A.cblk & 2));
      var blkBx = (cnx < -0.25 && (B.cblk & 1)) || (cnx > 0.25 && (B.cblk & 2));
      var blkAy = cny < -0.15 && ((A.cblk & 4) || loA);
      var blkBy = cny > 0.15 && ((B.cblk & 4) || loB);
      var blkA = blkAx || blkAy, blkB = blkBx || blkBy;
      var shA = A.invM / (A.invM + B.invM), shB = 1 - shA;
      if (blkB && !blkA) { shA = 1; shB = 0; }
      else if (blkA && !blkB) { shA = 0; shB = 1; }
      var shAx = blkBx && !blkAx ? 1 : (blkAx && !blkBx ? 0 : shA), shBx = 1 - shAx;
      var shAy = blkBy && !blkAy ? 1 : (blkAy && !blkBy ? 0 : shA), shBy = 1 - shAy;
      if (cnx > 0.5 && (A.cblk & 1)) B.cblk |= 1;
      if (cnx < -0.5 && (B.cblk & 1)) A.cblk |= 1;
      if (cnx < -0.5 && (A.cblk & 2)) B.cblk |= 2;
      if (cnx > 0.5 && (B.cblk & 2)) A.cblk |= 2;
      if (cny < -0.5 && (loA)) B.cblk |= 4;
      if (cny > 0.5 && (loB)) A.cblk |= 4;
      var cx = pcx / sum, cy = pcy / sum, rax = cx - A.x, ray = cy - A.y, rbx = cx - B.x, rby = cy - B.y;
      if (mates) {
        // team-mates don't knock each other about or launch the one in front: only the approaching speed is checked
        var into = (A.vx - B.vx) * side;
        if (into > 0) { if (A.vx * side > -B.vx * side) A.vx -= side * into; else B.vx += side * into; }
        // one coming down onto a team-mate stops on him instead of sinking into him (and slides off)
        var up = straddleA ? A : (straddleB ? B : (loA && B.y < A.y - 20 * msc ? B : (loB && A.y < B.y - 20 * msc ? A : upD)));
        var lo = up === A ? B : A, loG = up === A ? !!loB : !!loA, upG = up === A ? !!loA : !!loB;
        if (mateVert) {
          if (loG) up.cblk |= 4;
          var effPM = part > 0 ? part : 0.25;
          if (loG && up.vy > lo.vy && (up.vy > -180 || deepCore > 3 * msc)) {
            up.vy = Math.min(up.vy, Math.max(lo.vy, -120));
            if (deepest > PP_SLOP) shiftPlayer(up, 0, -Math.min((deepest - PP_SLOP) * 0.45, 7 * msc) * effPM);
          } else if (up.vy > lo.vy && !upG && mateDrop) {
            var dvY = up.vy - lo.vy, imU = up.invM / (up.invM + lo.invM), imL = 1 - imU;
            if (blocked(lo, 0, 1)) { up.vy = lo.vy; }
            else if (blocked(up, 0, -1)) { lo.vy = up.vy; }
            else if (lo.upHop && lo.vy < -150) { lo.vy = Math.max(lo.vy * 0.45, -180); up.vy = Math.min(up.vy, lo.vy); }
            else { up.vy -= dvY * imU; lo.vy += dvY * imL; }
            if (deepest > PP_SLOP) {
              var py = Math.min((deepest - PP_SLOP) * 0.45, 7 * msc) * effPM;
              if (blocked(lo, 0, 1) || (lo.upHop && lo.vy < 0 && !blocked(up, 0, -1))) shiftPlayer(up, 0, -py);
              else if (blocked(up, 0, -1)) shiftPlayer(lo, 0, py);
              else { shiftPlayer(up, 0, -py * imU); shiftPlayer(lo, 0, py * imL); }
            }
          }
        }
        // for positional/separation pushes: only the teammate behind backs off unless deep core overlap or upper straddling/landing on grounded lower
        var backA = side * A.f > 0, bk = backA ? A : B, fr = backA ? B : A;
        var blkBk = backA ? blkA : blkB, blkFr = backA ? blkB : blkA;
        if (mateVert) {
          if (up === A) { shA = 1; shB = 0; } else { shA = 0; shB = 1; }
        } else if (deepCore > 4.5 * msc && (loA || loB || mateDrop)) {
          if (blkA && !blkB) { shA = 0; shB = 1; } else if (blkB && !blkA) { shA = 1; shB = 0; } else { shA = 0.5; shB = 0.5; }
        } else if (!blkBk) {
          if (fr.vx * fr.f < -150 && Math.abs(bk.vx) < 150 && !blkFr) { shA = 0.5; shB = 0.5; }
          else if (backA) { shA = 1; shB = 0; } else { shA = 0; shB = 1; }
        } else if (!blkFr) {
          if (backA) { shA = 0; shB = 1; } else { shA = 1; shB = 0; }
        }
      } else {
        // one bump at the middle of the touching parts (body velocity only: leg/arm swing speed is for kicking the ball,
        // never for launching or spinning other players)
        var vyA0 = A.vy, vyB0 = B.vy;
        var vax = A.vx - A.w * ray, vay = A.vy + A.w * rax;
        var vbx = B.vx - B.w * rby, vby = B.vy + B.w * rbx;
        var vn = (vbx - vax) * cnx + (vby - vay) * cny;
        if (vn < 0) {
          var rna = rax * cny - ray * cnx, rnb = rbx * cny - rby * cnx;
          var imA = blkA && !blkB ? 0 : A.invM, iiA = blkA && !blkB ? 0 : A.invI;
          var imB = blkB && !blkA ? 0 : B.invM, iiB = blkB && !blkA ? 0 : B.invI;
          var denom = imA + imB + rna * rna * iiA + rnb * rnb * iiB;
          if (denom > 1e-12) {
            var jn = -(1 + PP_E) * vn / denom;
            A.vx -= jn * cnx * imA; A.vy -= jn * cny * imA;
            B.vx += jn * cnx * imB; B.vy += jn * cny * imB;
            // gentle body-bump torque: clamp per-step delta & prevent player-player collisions from spinning up |w| wildly
            var dwA = -rna * jn * iiA, dwB = rnb * jn * iiB;
            if (dwA > 3.0) dwA = 3.0; else if (dwA < -3.0) dwA = -3.0;
            if (dwB > 3.0) dwB = 3.0; else if (dwB < -3.0) dwB = -3.0;
            var nwA = A.w + dwA, nwB = B.w + dwB;
            if (Math.abs(nwA) > 10.0 && Math.abs(nwA) > Math.abs(A.w)) nwA = Math.abs(A.w) > 10.0 ? A.w : (nwA > 0 ? 10.0 : -10.0);
            if (Math.abs(nwB) > 10.0 && Math.abs(nwB) > Math.abs(B.w)) nwB = Math.abs(B.w) > 10.0 ? B.w : (nwB > 0 ? 10.0 : -10.0);
            A.w = nwA; B.w = nwB;
          }
        }
        // standing on another player: something to jump off - (v4.9) only if that one stands firmly on the ground himself
        if (onA) { if (B.gT < GROUND_CT) A.cT = 0; } else if (onB) { if (A.gT < GROUND_CT) B.cT = 0; }
      }
      var slop = Math.min(PP_SLOP, 0.9 * msc);
      var over = Math.max(deepCore, deepest) - slop;
      if (over > 0) {
        var effP = part > 0 ? part : 0.25;
        var tgt = Math.min(deepCore > 5 * msc ? (mates ? 560 : 780) : (mates ? 280 : PP_SEP_V), over * (deepCore > 5 * msc ? 38 : PP_SEP_K));
        var vrel = (B.vx - A.vx) * cnx + (B.vy - A.vy) * cny;
        if (vrel < tgt) {
          var dvT = tgt - vrel;
          // allow full horizontal + upward slide-off separation when a core overlap or upper-vs-grounded mate requires it
          if (mates && (mateVert || (deepCore > 4.5 * msc && (loA || loB || mateDrop)))) {
            var mshAx = blkA && blkB ? shAx : shA, mshBx = blkA && blkB ? shBx : shB;
            var mshAy = blkA && blkB ? shAy : shA, mshBy = blkA && blkB ? shBy : shB;
            A.vx -= cnx * dvT * mshAx; B.vx += cnx * dvT * mshBx;
            if (mateVert) { A.vy -= cny * dvT * mshAy; B.vy += cny * dvT * mshBy; }
          } else if (!mates && blkA && blkB) {
            A.vx -= cnx * dvT * shAx; A.vy -= cny * dvT * shAy;
            B.vx += cnx * dvT * shBx; B.vy += cny * dvT * shBy;
          } else {
            separate(A, B, cnx, cny, dvT, shA, shB, mates);
          }
        }
        if (!mates) {
          // never stack player-player separation on top of a jump to launch players sky-high
          if (A.vy < vyA0 && A.vy < -1120) A.vy = Math.min(vyA0, -1120);
          if (B.vy < vyB0 && B.vy < -1120) B.vy = Math.min(vyB0, -1120);
        }
        var sm = Math.min(Math.max(msc, 0.55), 1.15);
        var deepAny = deepCore > 5 * msc || deepest > 9 * msc;
        var maxStep = (deepCore > 5 * msc ? (mates ? 12 : 12.5) : (deepest > 9 * msc ? (mates ? 8.5 : 10) : (mates ? 5.2 : 6.4))) * sm;
        var posK = deepAny ? 0.72 : 0.55;
        var subP = effP < 0.28 ? 0.5 : effP;
        var c = over <= 4 * msc
          ? Math.min(over * 0.35 * subP, 1.3 * sm * effP)
          : Math.min(over * posK * subP, maxStep * effP);
        var pshAx = !mates && blkA && blkB ? shAx : shA, pshBx = !mates && blkA && blkB ? shBx : shB;
        var pshAy = !mates && blkA && blkB ? shAy : shA, pshBy = !mates && blkA && blkB ? shBy : shB;
        var sdxA = -cnx * c * pshAx, sdyA = -cny * c * pshAy;
        var sdxB = cnx * c * pshBx, sdyB = cny * c * pshBy;
        // never push a grounded player downward below the floor only to have ground clamp push him back into the upper player
        if (loA && sdyA > 0) { if (!loB) sdyB -= sdyA; sdyA = 0; }
        if (loB && sdyB > 0) { if (!loA) sdyA -= sdyB; sdyB = 0; }
        shiftPlayer(A, sdxA, sdyA); shiftPlayer(B, sdxB, sdyB);
      }
    }
    // (a moment apart doesn't start the count again: it only winds down, twice as fast)
    if (!touch) { w.stick[k] = Math.max(0, w.stick[k] - 2 * DT * part); if (w.stick[k] === 0) w.side[k] = 0; return; }
    if (!w.side[k] || deepCore > 2.5 * msc) w.side[k] = side;
    w.stick[k] += DT * part;
    var late = w.stick[k] - STICK_T;
    if (late > 0) {
      // still in touch: they move apart sideways (eased in, then steadily), as real motion, not by moving the bodies
      var sep = Math.min(STICK_V, late * STICK_V * 4), gap = (B.vx - A.vx) * side;
      if (gap < sep) {
        var pa = 0.5, pb = 0.5;
        if (blocked(A, -side, 0)) { pa = 0; pb = 1; } else if (blocked(B, side, 0)) { pa = 1; pb = 0; }
        separate(A, B, side, 0, sep - gap, pa, pb, mates);
      }
    }
  }

  // how bouncy the floor is under the ball (out of bounds behind a basketball pole it hardly bounces)
  function groundE(A, b) { return A.outX > 0 && (b.x < A.outX || b.x > W - A.outX) ? Math.min(A.outE, A.P.ballE) : A.P.ballE; }

  // ball vs world; `ev` is an events array or null, `w` (optional) adds power-up shields
  // ---- a ball with corners (v4.3.1) ----
  // how far it reaches from its centre in the direction (dx, dy); tmpS: the point that reaches there (from the centre;
  // the middle of a side lying that way when its two corners are as far)
  var tmpS = [0, 0], SHAPE_GRIP = 1.8, SHAPE_SETTLE = 4;
  function reachTo(b, P, dx, dy) {
    var n = P.shapeN, rc = P.shapeRc, a0 = b.ang + P.shapeA0, st = 2 * Math.PI / n, best = -1e9, i, a, h;
    for (i = 0; i < n; i++) { a = a0 + i * st; h = (Math.cos(a) * dx + Math.sin(a) * dy) * rc; if (h > best) best = h; }
    var sx = 0, sy = 0, cnt = 0, tol = rc * 0.03;
    for (i = 0; i < n; i++) {
      a = a0 + i * st; var vx = Math.cos(a) * rc, vy = Math.sin(a) * rc;
      if (vx * dx + vy * dy > best - tol) { sx += vx; sy += vy; cnt++; }
    }
    tmpS[0] = sx / cnt; tmpS[1] = sy / cnt;
    return best;
  }
  // a hit at the point (rx, ry) of the ball (from its centre) on a surface with the normal (nx, ny) moving at (svx,
  // svy): bounce e, friction mu - it turns the ball (a corner landing first tips it over). Returns the speed it hit at
  // (< 0), or 0 when it was not moving into it
  function shapeHit(b, P, rx, ry, nx, ny, e, mu, svx, svy) {
    var I = P.ballI, vx = b.vx - b.spin * ry - svx, vy = b.vy + b.spin * rx - svy, vn = vx * nx + vy * ny;
    if (vn >= 0) return 0;
    var rn = rx * ny - ry * nx, jn = -(1 + e) * vn / (1 + rn * rn / I);
    b.vx += jn * nx; b.vy += jn * ny; b.spin += rn * jn / I;
    var tx = -ny, ty = nx;
    vx = b.vx - b.spin * ry - svx; vy = b.vy + b.spin * rx - svy;
    var vt = vx * tx + vy * ty, rt = rx * ty - ry * tx, jt = -vt / (1 + rt * rt / I), lim = mu * jn;
    if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
    b.vx += jt * tx; b.vy += jt * ty; b.spin += rt * jt / I;
    return vn;
  }
  function ballStaticShaped(A, b, ev, first, w) {
    var P = A.P, rc = P.shapeRc, h, pen, vn;
    var cr = w && w.hz.craters.length ? groundAt(w.hz.craters, b.x, tmpG) : null;
    var gy = GROUND, gk = 1, gnx = 0, gny = -1;
    if (cr && cr[0] > 0) { gy = GROUND + cr[0]; gk = 1 / Math.sqrt(1 + cr[1] * cr[1]); gnx = cr[1] * gk; gny = -gk; }
    h = reachTo(b, P, -gnx, -gny);
    pen = h - (gy - b.y) * gk;
    if (pen > 0) {
      b.x += gnx * pen; b.y += gny * pen;
      var rx = tmpS[0], ry = tmpS[1], vin = -((b.vx - b.spin * ry) * gnx + (b.vy + b.spin * rx) * gny);
      // (the ground grips it hard enough that it tips over its corners rather than sliding along)
      vn = shapeHit(b, P, rx, ry, gnx, gny, vin > 45 ? groundE(A, b) : 0, SHAPE_GRIP, 0, 0);
      if (ev && -vn > 120) ev.push({ t: 'bounce', x: b.x + rx, y: gy, v: -vn });
      b.touchGround = true;
      if (first) {
        b.vx -= b.vx * wetRoll(P) * DT; b.spin -= b.spin * Math.min(1, SHAPE_SETTLE * DT);
        // nearly still on the ground: it comes to lie flat on a side (no endless little rocking)
        if (Math.abs(b.spin) < 1.5 && Math.abs(b.vx) < 40 && Math.abs(b.vy) < 40) {
          var st = 2 * Math.PI / P.shapeN, off = b.ang - Math.round(b.ang / st) * st;
          b.ang -= off * 0.15; b.spin *= 0.6; b.vx *= 0.9;
        }
      }
    }
    // the side walls and the sky
    h = reachTo(b, P, -1, 0);
    if (b.x - h < 0) { b.x = h; vn = shapeHit(b, P, tmpS[0], tmpS[1], 1, 0, 0.75, 0.2, 0, 0); if (ev && -vn > 150) ev.push({ t: 'wall', x: 0, y: b.y, v: -vn }); }
    h = reachTo(b, P, 1, 0);
    if (b.x + h > W) { b.x = W - h; vn = shapeHit(b, P, tmpS[0], tmpS[1], -1, 0, 0.75, 0.2, 0, 0); if (ev && -vn > 150) ev.push({ t: 'wall', x: W, y: b.y, v: -vn }); }
    h = reachTo(b, P, 0, -1);
    if (b.y - h < CEIL) { b.y = CEIL + h; shapeHit(b, P, tmpS[0], tmpS[1], 0, 1, 0.6, 0.2, 0, 0); }
    // posts, crossbars, objects, shields: the ball reaches towards it as far as its shape does that way
    var segs = A.segs, n = segs.length;
    var s0 = w && w.fx.shield[0] > 0 ? A.shield[0] : null, s1 = w && w.fx.shield[1] > 0 ? A.shield[1] : null;
    for (var k = 0; k < n + 2; k++) {
      var s = k < n ? segs[k] : (k === n ? s0 : s1);
      if (!s || b.x < s.bx0 - rc || b.x > s.bx1 + rc || b.y < s.by0 - rc || b.y > s.by1 + rc) continue;
      closest(s, b.x, b.y, tmp2);
      var dx = b.x - tmp2[0], dy = b.y - tmp2[1], d2 = dx * dx + dy * dy, rmax = rc + s.r;
      if (d2 >= rmax * rmax || d2 < 1e-9) continue;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      h = reachTo(b, P, -nx, -ny);
      if (d >= h + s.r) continue;
      b.x += nx * (h + s.r - d); b.y += ny * (h + s.r - d);
      var cx = tmpS[0], cy = tmpS[1];
      if (s.obj) {
        var svx = s.vx - s.w * (tmp2[1] - s.cy), svy = s.vy + s.w * (tmp2[0] - s.cx);
        vn = shapeHit(b, P, cx, cy, nx, ny, s.e, 0.1, svx, svy);
        if (ev && vn < -150) ev.push({ t: 'obj', x: tmp2[0], y: tmp2[1], v: -vn, e: s.e });
        if (w && vn < -40) b.objT = w.time;
      } else {
        vn = shapeHit(b, P, cx, cy, nx, ny, 0.6, 0.1, 0, 0);
        if (ev && vn < -150) ev.push({ t: k < n ? 'post' : 'shield', x: tmp2[0], y: tmp2[1], v: -vn });
      }
    }
  }

  function ballStatic(A, b, ev, first, w) {
    var P = A.P, R = P.ballR;
    if (P.shapeN) { ballStaticShaped(A, b, ev, first, w); return; }
    var cr = w && w.hz.craters.length ? groundAt(w.hz.craters, b.x, tmpG) : null;
    if (cr && cr[0] > 0) {
      // inside a crater: bounce off (and roll down) its sloping floor
      var gy = GROUND + cr[0], gk = 1 / Math.sqrt(1 + cr[1] * cr[1]), gnx = cr[1] * gk, gny = -gk;
      if (b.y + R > gy) {
        var pen = (b.y + R - gy) * gk;
        b.x += gnx * pen; b.y += gny * pen;
        var vn = b.vx * gnx + b.vy * gny;
        if (vn < 0) {
          if (ev && -vn > 120) ev.push({ t: 'bounce', x: b.x, y: gy, v: -vn });
          var e = -vn > 45 ? groundE(A, b) : 0;
          b.vx -= (1 + e) * vn * gnx; b.vy -= (1 + e) * vn * gny;
        }
        b.touchGround = true;
        if (first) { b.vx -= b.vx * wetRoll(P) * DT; if (!P.oval) b.spin = b.vx / R; }
      }
    } else if (b.y + R > GROUND) {
      b.y = GROUND - R;
      if (b.vy > 0) {
        var vin = b.vy;
        if (ev && vin > 120) ev.push({ t: 'bounce', x: b.x, y: GROUND, v: vin });
        b.vy = -vin * groundE(A, b);
        if (b.vy > -45) b.vy = 0;
        if (P.oval) { b.vx += Math.sin(2 * b.ang) * vin * 0.35; b.spin += Math.cos(2 * b.ang) * vin * 0.02; }
      }
      b.touchGround = true;
      if (first) {
        b.vx -= b.vx * wetRoll(P) * DT;
        if (!P.oval) b.spin = b.vx / R;
      }
    }
    if (b.x - R < 0) { b.x = R; if (b.vx < 0) { b.vx = -b.vx * 0.75; if (ev && b.vx > 150) ev.push({ t: 'wall', x: 0, y: b.y, v: b.vx }); } }
    else if (b.x + R > W) { b.x = W - R; if (b.vx > 0) { b.vx = -b.vx * 0.75; if (ev && -b.vx > 150) ev.push({ t: 'wall', x: W, y: b.y, v: -b.vx }); } }
    if (b.y - R < CEIL) { b.y = CEIL + R; if (b.vy < 0) b.vy = -b.vy * 0.6; }
    var segs = A.segs, n = segs.length;
    var s0 = w && w.fx.shield[0] > 0 ? A.shield[0] : null, s1 = w && w.fx.shield[1] > 0 ? A.shield[1] : null;
    for (var k = 0; k < n + 2; k++) {
      var s = k < n ? segs[k] : (k === n ? s0 : s1);
      if (!s || b.x < s.bx0 - R || b.x > s.bx1 + R || b.y < s.by0 - R || b.y > s.by1 + R) continue;
      closest(s, b.x, b.y, tmp2);
      var dx = b.x - tmp2[0], dy = b.y - tmp2[1], rr = R + s.r;
      var d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 1e-9) {
        var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        b.x += nx * (rr - d); b.y += ny * (rr - d);
        if (s.obj) {
          // an object of a custom sport: its own bounce, and its speed where the ball meets it (moving ones)
          var svx = s.vx - s.w * (tmp2[1] - s.cy), svy = s.vy + s.w * (tmp2[0] - s.cx), rvx = b.vx - svx, rvy = b.vy - svy, ovn = rvx * nx + rvy * ny;
          if (ovn < 0) {
            if (ev && ovn < -150) ev.push({ t: 'obj', x: tmp2[0], y: tmp2[1], v: -ovn, e: s.e });
            // (a real hit, not the ball lying on it: a goal it goes on to is the object's, not a shot - v4.3.1)
            if (w && ovn < -40) b.objT = w.time;
            b.vx -= (1 + s.e) * ovn * nx; b.vy -= (1 + s.e) * ovn * ny;
            var ovt = -rvx * ny + rvy * nx;
            b.vx -= -ny * ovt * 0.08; b.vy -= nx * ovt * 0.08;
          }
          continue;
        }
        var vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          if (ev && vn < -150) ev.push({ t: k < n ? 'post' : 'shield', x: tmp2[0], y: tmp2[1], v: -vn });
          b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny;
          var vt = -b.vx * ny + b.vy * nx;
          b.vx -= -ny * vt * 0.08; b.vy -= nx * vt * 0.08;
        }
      }
    }
  }

  // the last touch: who, with what, in which posture (airborne = no contact with the ground or anyone for a moment)
  // (v4.5) volleyball: the first touch of a ball that comes over from the other side, on the player's own half, sends it
  // up a bit higher (BUMP_UP times as fast upwards) so a team-mate has time to get under it and play it on
  var BUMP_UP = 1.2;
  function volleyBump(w, b, p) {
    if (w.arena.type !== 'volley' || b.lastTeam !== 1 - p.team || b.vy >= 0 || (b.x < W / 2) !== (p.team === 0)) return;
    b.vy *= BUMP_UP;
  }
  function touched(w, b, p, kind) {
    b.lastTeam = p.team; b.lastBy[p.team] = p.id; b.lastPid = p.id; b.touchT[p.team] = w.time; b.stillT = 0;
    b.lastKind = kind; b.lastAng = p.a; b.lastX = b.x; b.lastY = b.y;
    b.lastAir = p.cT > 0.06 && p.gT > 0.06; b.lastLeg = p.leg;
  }
  // a bicycle kick: the scoring side's player was last to touch the ball, with the raised kicking leg,
  // in the air and upside down (head well below the hips)
  function isBicycle(b, team) {
    return b.lastTeam === team && b.lastKind === 'kick' && b.lastAir && b.lastLeg > 1.0 && Math.abs(b.lastAng) > BICYCLE_ANG;
  }

  function ballPlayer(w, b, bi, p, P) {
    var R = P.ballR, Rm = P.shapeN ? P.shapeRc : R; // (a ball with corners: as far as it reaches towards each part)
    var dx = b.x - p.x, dy = b.y - p.y, lim = 125 * p.sc + Rm;
    if (dx * dx + dy * dy > lim * lim) return;
    var kicking = p.legW > 3, popping = p.popT > 0;
    var boost = w.fx.kick[p.team] > 0 ? 1.55 : 1;
    if (kicking) legKick(w, b, p, P, boost);
    for (var j = 0; j < NS; j++) {
      // a swinging leg (or the feet of a player taking off) gets a slightly bigger reach
      // so balls lying near the feet are caught
      var lower = j < 2 || (j >= NB && !p.arm);
      var reach = kicking && j >= NB ? KICK_REACH : (popping && lower ? (p.arm && b.y > GROUND - LOW_BALL_H * p.sc ? POP_REACH_ARM : POP_REACH) : 0);
      var nx = b.x - p.sx[j], ny = b.y - p.sy[j], rr = Rm + p.rad[j] + reach;
      var d2 = nx * nx + ny * ny;
      if (d2 >= rr * rr || d2 < 1e-9) continue;
      var d = Math.sqrt(d2);
      nx /= d; ny /= d;
      if (P.shapeN) { rr = reachTo(b, P, -nx, -ny) + p.rad[j] + reach; if (d >= rr) continue; }
      var pen = rr - reach - d;
      var cx = p.sx[j] + nx * p.rad[j], cy = p.sy[j] + ny * p.rad[j];
      var rx = cx - p.x, ry = cy - p.y;
      var vpx = p.vx - p.w * ry + p.ex[j], vpy = p.vy + p.w * rx + p.ey[j];
      var rvx = b.vx - vpx, rvy = b.vy - vpy;
      // a swinging leg scoops the ball: it always leaves at least at the map's kick angle,
      // so a ball lying dead on the ground can still be lofted towards a hoop or posts
      var kx = nx, ky = ny;
      // (arms: swinging, or held up - a block swats the ball forward, it doesn't just bounce it back up into the ring)
      if (j >= NB && p.arm && (kicking || p.press) && nx * p.f < ARM_FWD) { kx = p.f * ARM_FWD; ky = -ARM_FWD_UP; }
      else if (j >= NB && kicking && ny > -P.liftSin) { kx = p.f * P.liftCos; ky = -P.liftSin; }
      else if (popping && lower) {
        // taking off with the ball at the feet flicks it up: forward at the kick angle,
        // or almost straight up when it lies behind the player (only near the ground, not when tilting/falling)
        if (nx * p.f >= 0) { if (ny > -P.liftSin) { kx = p.f * P.liftCos; ky = -P.liftSin; } }
        else if (ny > -POP_SIN && p.vy <= 0 && Math.abs(p.a) < 0.9 && b.y > GROUND - 100 * p.sc) { kx = -p.f * POP_COS; ky = -POP_SIN; }
      }
      var vn = rvx * kx + rvy * ky;
      if (vn >= 0 && (kx !== nx || ky !== ny)) { kx = nx; ky = ny; vn = rvx * nx + rvy * ny; }
      if (vn < 0) {
        nx = kx; ny = ky;
        var rn = rx * ny - ry * nx;
        var e = j >= NB ? P.kickE : (j === HEAD ? 0.55 : 0.4);
        var jn = -(1 + e) * vn / (P.ballInvM + p.invM + rn * rn * p.invI);
        if (j >= NB) jn *= boost;
        b.vx += jn * nx * P.ballInvM; b.vy += jn * ny * P.ballInvM;
        if (j >= NB && p.arm) capThrow(b, boost); // (any touch of the hands)
        p.vx -= jn * nx * p.invM * 0.6; p.vy -= jn * ny * p.invM * 0.6; p.w -= rn * jn * p.invI * 0.6;
        var vt = -rvx * ny + rvy * nx;
        b.spin += vt / R * 0.3;
        var kind = j >= NB ? (p.arm ? 'hand' : 'kick') : (j === HEAD ? 'head' : 'body');
        volleyBump(w, b, p);
        touched(w, b, p, kind);
        if (w.events && jn > 250) w.events.push({ t: kind, x: cx, y: cy, v: jn, team: p.team, id: p.id, boost: boost > 1 });
      } else if (pen > 0 && j < NB && nx * p.f < 0 && p.cT > 0.05 && (p.vy > 0 || p.a * p.f > 0.2)) {
        // ball resting on a jumping/downward-tilting player's back: push it off naturally instead of sticking
        var push = Math.max(0, 70 - vn);
        if (push > 0) {
          b.vx += nx * push; b.vy += ny * push;
          touched(w, b, p, 'body');
        }
      }
      if (pen > 0) {
        var sx = b.x - p.sx[j], sy = b.y - p.sy[j];
        sx /= d; sy /= d;
        b.x += sx * pen * 0.8; b.y += sy * pen * 0.8;
        shiftPlayer(p, -sx * pen * 0.2, -sy * pen * 0.2);
      }
    }
  }

  // The swinging leg is checked as a whole capsule (hip -> foot) so a ball anywhere along
  // the sweep gets kicked, and it always leaves at least at the map's kick angle.
  function legKick(w, b, p, P, boost) {
    var R = P.ballR, hl = ((p.arm ? ARM_H : HIP_H) - COM_H) * p.sc, ca = Math.cos(p.a), sa = Math.sin(p.a), f = p.f;
    var hx = p.x + sa * hl, hy = p.y - ca * hl;
    var fx = p.sx[NS - 1], fy = p.sy[NS - 1];
    var dx = fx - hx, dy = fy - hy, l2 = dx * dx + dy * dy;
    var t = ((b.x - hx) * dx + (b.y - hy) * dy) / l2;
    if (t < 0.25) return; // the thigh next to the hip doesn't kick
    if (t > 1) t = 1;
    var cx = hx + dx * t, cy = hy + dy * t;
    var nx = b.x - cx, ny = b.y - cy, d = Math.sqrt(nx * nx + ny * ny);
    var segR = (p.arm ? ARM[0][1] + (ARM[1][1] - ARM[0][1]) * t : 7.5 + (9 - 7.5) * t) * p.sc;
    var rr = (P.shapeN && d >= 1e-6 ? reachTo(b, P, -nx / d, -ny / d) : R) + segR + KICK_REACH; // (a ball with corners: as far as it reaches that way)
    if (d >= rr || d < 1e-6) return;
    nx /= d; ny /= d;
    if (p.arm && nx * f < ARM_FWD) { nx = f * ARM_FWD; ny = -ARM_FWD_UP; }
    else if (ny > -P.liftSin) { nx = f * P.liftCos; ny = -P.liftSin; }
    // contact velocity: body motion + leg swing at that point of the leg
    var rx = cx - p.x, ry = cy - p.y, s = t * (p.arm ? ARM : LEG)[1][0] * p.sc;
    var sp = Math.sin(p.leg), cp = Math.cos(p.leg);
    var tx = ca * f * cp + sa * sp, ty = sa * f * cp - ca * sp;
    var vpx = p.vx - p.w * ry + p.legW * s * tx, vpy = p.vy + p.w * rx + p.legW * s * ty;
    var vn = (b.vx - vpx) * nx + (b.vy - vpy) * ny;
    if (vn >= 0) return;
    var rn = rx * ny - ry * nx;
    var jn = -(1 + P.kickE) * vn / (P.ballInvM + p.invM + rn * rn * p.invI) * boost;
    b.vx += jn * nx * P.ballInvM; b.vy += jn * ny * P.ballInvM;
    if (p.arm) capThrow(b, boost);
    p.vx -= jn * nx * p.invM * 0.6; p.vy -= jn * ny * p.invM * 0.6; p.w -= rn * jn * p.invI * 0.6;
    b.spin += p.f * 8;
    var kind = p.arm ? 'hand' : 'kick';
    volleyBump(w, b, p);
    touched(w, b, p, kind);
    if (w.events && jn > 250) w.events.push({ t: kind, x: cx, y: cy, v: jn, team: p.team, id: p.id, boost: boost > 1 });
  }

  function capThrow(b, boost) {
    var v2 = b.vx * b.vx + b.vy * b.vy, vm = ARM_VMAX * boost;
    if (v2 > vm * vm) { var k = vm / Math.sqrt(v2); b.vx *= k; b.vy *= k; }
  }

  function ballBall(a, b, R) {
    var dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, rr = 2 * R;
    if (d2 >= rr * rr || d2 < 1e-9) return;
    var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = rr - d;
    a.x -= nx * pen / 2; a.y -= ny * pen / 2; b.x += nx * pen / 2; b.y += ny * pen / 2;
    var vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn < 0) { var j = -0.9 * vn; a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny; }
  }

  // returns the team a ball scores for this step, or -1 (goal / hoop / posts / net games)
  function checkScore(A, b) {
    var R = A.P.ballR;
    switch (A.type) {
      case 'goal':
        // the whole ball has to be over the goal line (the goal mouth), under the crossbar
        if (b.y > A.goalTop + 4) {
          if (b.x + R < A.goalD) return 1;
          if (b.x - R > W - A.goalD) return 0;
        }
        return -1;
      case 'hoop': {
        // only a ball that has been all the way above the rim (inside the ring) and then drops through counts; one
        // coming in at the height of the rim, half below it, does not (b.over: the team it would score for, or -1)
        var inL = b.x > A.boardX && b.x < A.rimFront, inR = b.x < W - A.boardX && b.x > W - A.rimFront;
        if (!inL && !inR) b.over = -1;
        else if (b.y + R <= A.rimY) b.over = inL ? 1 : 0;
        if (b.prevY < A.rimY && b.y >= A.rimY && b.vy > 0) {
          if (inL && b.over === 1) return 1;
          if (inR && b.over === 0) return 0;
        }
        return -1;
      }
      case 'posts':
        if (b.y < A.barY - 4) {
          if (b.prevX >= A.postX && b.x < A.postX) return 1;
          if (b.prevX <= W - A.postX && b.x > W - A.postX) return 0;
        }
        return -1;
      case 'volley':
        if (b.touchGround) return b.x < W / 2 ? 1 : 0;
        return -1;
    }
    return -1;
  }

  // ---- power-ups ----
  function spawnItem(w) {
    var A = w.arena, it = w.item, list = A.itemList;
    it.on = true; it.landed = false; it.life = 6;
    it.type = list[Math.floor(rand(w) * list.length)];
    if (A.split) it.x = (rand(w) < 0.5 ? 220 : W / 2 + 120) + rand(w) * (W / 2 - 340);
    else it.x = 260 + rand(w) * (W - 520);
    it.y = -40;
    if (w.events) w.events.push({ t: 'item', type: it.type, x: it.x, y: it.y });
  }
  function applyItem(w, p, type) {
    var fx = w.fx, dur = ITEMS[type].dur * (w.arena.itemDur || 1);
    if (type === 'kick') fx.kick[p.team] = dur;
    else if (type === 'shield') fx.shield[p.team] = dur;
    else if (type === 'magnet') { fx.magnetT = dur; fx.magnetId = p.id; }
    else if (type === 'freeze') fx.freeze[1 - p.team] = dur;
    else if (type === 'big') fx.big[p.id] = dur;
    if (w.events) w.events.push({ t: 'pickup', type: type, id: p.id, team: p.team, x: w.item.x, y: w.item.y });
  }
  function updateItems(w, dt) {
    var A = w.arena, fx = w.fx, pl = w.players, i;
    for (i = 0; i < 2; i++) {
      if (fx.kick[i] > 0) fx.kick[i] -= dt;
      if (fx.shield[i] > 0) fx.shield[i] -= dt;
      if (fx.freeze[i] > 0) fx.freeze[i] -= dt;
    }
    if (fx.magnetT > 0) fx.magnetT -= dt;
    for (i = 0; i < 4; i++) {
      var p = pl[i];
      if (fx.big[i] > 0) fx.big[i] -= dt;
      var target = fx.big[i] > 0 ? p.baseSc * BIG_SCALE : p.baseSc;
      if (Math.abs(p.sc - target) > 1e-3) {
        var ns = p.sc + Math.max(-1.5 * dt, Math.min(1.5 * dt, target - p.sc));
        p.y -= COM_H * (ns - p.sc); // grow upwards, not into the floor
        setScale(p, ns);
      }
    }
    if (!A.items) return;
    var it = w.item;
    if (!it.on) {
      w.itemT -= dt;
      if (w.itemT <= 0) spawnItem(w);
      return;
    }
    if (!it.landed) {
      it.y += 150 * dt;
      var floor = GROUND - 26;
      if (it.y >= floor) { it.y = floor; it.landed = true; }
    } else {
      it.life -= dt;
      if (it.life <= 0) { it.on = false; w.itemT = (7 + rand(w) * 5) * A.itemWait; return; }
    }
    for (i = 0; i < 4; i++) {
      var q = pl[i];
      if (!q.active) continue;
      var ddx = q.x - it.x, ddy = q.y - it.y;
      if (ddx * ddx + ddy * ddy > 200 * 200) continue;
      for (var j = 0; j < NS; j++) {
        var ex = q.sx[j] - it.x, ey = q.sy[j] - it.y, rr = q.rad[j] + 28;
        if (ex * ex + ey * ey < rr * rr) {
          applyItem(w, q, it.type);
          it.on = false; w.itemT = (8 + rand(w) * 5) * A.itemWait;
          return;
        }
      }
    }
  }

  // one button per team: both players of a team follow the same input
  var teamPress = [false, false, false, false];
  function step(w, press0, press1, iters) {
    teamPress[0] = teamPress[1] = !!press0;
    teamPress[2] = teamPress[3] = !!press1;
    return stepPlayers(w, teamPress, iters);
  }

  // the height of a moving crossbar at time t: from A.goalLo up to A.goalHi and back, about every 5.7 s
  function movingGoalH(A, t) { return A.goalLo + (A.goalHi - A.goalLo) * (0.5 + 0.5 * Math.sin(t * 1.1)); }

  // one button per player (4-player modes); presses[i] drives w.players[i]
  // simFast (used only by Bot lookahead): single-pass circles-only player-player collision (no adaptive sub-stepping)
  function stepPlayers(w, presses, iters, simFast) {
    var A = w.arena, P = A.P, dt = DT, pl = w.players, fx = w.fx, i, j, p, b, bi, nIt = iters || ITERS;
    var balls = w.balls, nb = balls.length, hz = w.hz;
    w.time += dt;
    if (hz.quakeT > 0) hz.quakeT -= dt;
    if (hz.rainT > 0) hz.rainT -= dt;
    rainK = rainLevel(hz);
    if (hz.torT > 0) { hz.torT -= dt; hz.torX = hz.torX0 + 90 * Math.sin((hz.torDur - hz.torT) * 1.1); }
    for (i = hz.craters.length - 1; i >= 0; i--) { hz.craters[i].t -= dt; if (hz.craters[i].t <= 0) hz.craters.splice(i, 1); }
    var qk = quakeLevel(hz);
    if (A.moveGoal) {
      // the crossbars ride up and down
      var top = GROUND - movingGoalH(A, w.time);
      A.goalTop = top;
      A.segs[0].y1 = A.segs[1].y1 = top - 20; A.segs[0].y2 = A.segs[1].y2 = top;
      boxSeg(A.segs[0]); boxSeg(A.segs[1]);
    }
    if (A.objs.length) moveObjs(A, w.time);
    // the body parts come from the state alone (so a copied or received world steps exactly like the original)
    for (i = 0; i < 4; i++) if (pl[i].active) shapes(pl[i]);
    for (i = 0; i < 4; i++) {
      p = pl[i];
      if (!p.active) continue;
      if (hz.stun[i] > 0) hz.stun[i] -= dt;
      var frozen = fx.freeze[p.team] > 0 || hz.stun[i] > 0;
      if (frozen) p.jumpKeep = p.jumpT = 0; // (a frozen / struck player doesn't jump, not even on a press from just before)
      control(w, p, frozen ? false : presses[i], P, dt);
      if (frozen) p.w *= 1 - 4 * dt;
      p.vy += P.g * dt;
      p.vx -= p.vx * 0.12 * dt;
      if (qk > 0 && p.cT < 0.1) p.vx += qk * 3500 * Math.sin(w.time * 31 + i * 1.7) * dt;
      var tp = torPull(hz, p.x, p.y);
      if (tp > 0) {
        // tornado: lifted to about TOR_TOP, swung around its axis and spun
        p.vy += ((p.y > TOR_TOP ? -900 : 300) - P.g - 3 * p.vy) * tp * dt;
        p.vx += (-16 * (p.x - hz.torX) - 0.4 * p.vx + 500 * Math.sin(w.time * 5 + i)) * tp * dt;
        p.w += (9 - p.w) * 2 * tp * dt;
      }
      p.gT += dt; p.cT += dt;
    }
    // adaptive sub-stepping only when two active players are close enough to interact (disabled in fast bot lookahead)
    var pSub = 1, nearAny = false;
    if (simFast) {
      for (i = 0; i < 4 && !nearAny; i++) {
        if (!pl[i].active) continue;
        for (j = i + 1; j < 4; j++) {
          if (!pl[j].active) continue;
          var rF = 115 * (pl[i].sc + pl[j].sc);
          if (Math.abs(pl[j].x - pl[i].x) < rF && Math.abs(pl[j].y - pl[i].y) < rF) { nearAny = true; break; }
        }
      }
    } else {
      for (i = 0; i < 4; i++) {
        if (!pl[i].active) continue;
        for (j = i + 1; j < 4; j++) {
          if (!pl[j].active) continue;
          var pA = pl[i], pB = pl[j];
          var dmax = (Math.hypot(pA.vx - pB.vx, pA.vy - pB.vy) + (Math.abs(pA.w) * pA.sc + Math.abs(pB.w) * pB.sc) * 95 + (Math.abs(pA.legW) * pA.sc + Math.abs(pB.legW) * pB.sc) * 70) * dt;
          var reachP = 120 * (pA.sc + pB.sc) + dmax;
          if (Math.abs(pB.x - pA.x) < reachP && Math.abs(pB.y - pA.y) < reachP) {
            nearAny = true;
            var stepLim = 4.5 * Math.min(pA.sc, pB.sc);
            if (dmax > stepLim) {
              var ns = Math.ceil(dmax / stepLim);
              if (ns > pSub) pSub = ns > 8 ? 8 : ns;
            }
          }
        }
      }
    }
    for (i = 0; i < 4; i++) pl[i].blk = 0;
    if (pSub > 1) {
      var subDt = dt / pSub, nSolve = 2;
      for (var ps = 0; ps < pSub; ps++) {
        for (i = 0; i < 4; i++) {
          p = pl[i];
          if (!p.active) continue;
          p.x += p.vx * subDt; p.y += p.vy * subDt;
          p.a = wrap(p.a + p.w * subDt);
          p.leg += p.legW * subDt;
        }
        for (var sit = 0; sit < nSolve; sit++) {
          for (i = 0; i < 4; i++) if (pl[i].active) { pl[i].cblk = pl[i].blk; shapes(pl[i]); playerStatic(A, pl[i], hz.craters); }
          for (var pi = 0; pi < 6; pi++) {
            var pd = PAIRD[pi];
            if (pl[pd[0]].active && pl[pd[1]].active) playerPlayer(w, pd[2], pl[pd[0]], pl[pd[1]], 1 / (pSub * nSolve), false);
          }
        }
      }
    } else {
      for (i = 0; i < 4; i++) {
        p = pl[i];
        if (!p.active) continue;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.a = wrap(p.a + p.w * dt);
        p.leg += p.legW * dt;
        if (p.anchor && p.vy < 120) {
          shapes(p);
          var fg = GROUND - (p.sy[0] + p.rad[0]);
          if (fg > 0 && fg < 10 * p.sc) { p.y += fg; var rf = p.sx[0] - p.x; if (p.vy < -p.w * rf) p.vy = -p.w * rf; }
        }
      }
      if (!nearAny) {
        for (i = 0; i < 6; i++) if (w.stick[i] > 0) { w.stick[i] = Math.max(0, w.stick[i] - 2 * DT); if (w.stick[i] === 0) w.side[i] = 0; }
      }
    }
    for (bi = 0; bi < nb; bi++) {
      b = balls[bi];
      b.prevX = b.x; b.prevY = b.y;
      b.vy += P.gBall * dt;
      if (bi === 0 && fx.magnetT > 0 && fx.magnetId >= 0) {
        // magnet: the ball is pulled towards the player who picked it up
        var mp = pl[fx.magnetId], mx = mp.x - b.x, my = mp.y - 40 * mp.sc - b.y, md = Math.sqrt(mx * mx + my * my);
        if (md > 50) { b.vx += mx / md * 1500 * dt; b.vy += my / md * 1500 * dt; }
      }
      var tb = torPull(hz, b.x, b.y);
      if (tb > 0) {
        b.vy += ((b.y > TOR_TOP ? -900 : 300) - P.gBall - 3 * b.vy) * tb * dt;
        b.vx += (-16 * (b.x - hz.torX) - 0.4 * b.vx + 600 * Math.sin(w.time * 5 + 2 + bi)) * tb * dt;
        b.spin += 20 * tb * dt;
      }
      var drag = 1 - P.ballDrag * dt;
      b.vx *= drag; b.vy *= drag;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.ang += b.spin * dt;
      b.touchGround = false;
    }
    for (var it = 0; it < nIt; it++) {
      if (pSub === 1 && (!simFast || it === 0)) {
        for (i = 0; i < 4; i++) if (pl[i].active) { pl[i].cblk = pl[i].blk; shapes(pl[i]); playerStatic(A, pl[i], hz.craters); }
        if (nearAny) {
          var pPart = simFast ? 1 : (1 / nIt);
          for (var pi2 = 0; pi2 < 6; pi2++) {
            var pd2 = PAIRD[pi2];
            if (pl[pd2[0]].active && pl[pd2[1]].active) playerPlayer(w, pd2[2], pl[pd2[0]], pl[pd2[1]], pPart, simFast);
          }
        }
      }
      for (bi = 0; bi < nb; bi++) {
        b = balls[bi];
        ballStatic(A, b, it === 0 ? w.events : null, it === 0, w);
        for (i = 0; i < 4; i++) if (pl[i].active) ballPlayer(w, b, bi, pl[i], P);
      }
      if (nb > 1) ballBall(balls[0], balls[1], P.ballR);
    }
    if (pSub > 1) {
      for (i = 0; i < 4; i++) if (pl[i].active) { shapes(pl[i]); playerStatic(A, pl[i], hz.craters); }
    }
    for (bi = 0; bi < nb; bi++) {
      b = balls[bi];
      var sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 > BALL_MAX * BALL_MAX) { var k = BALL_MAX / Math.sqrt(sp2); b.vx *= k; b.vy *= k; }
      if (b.spin > 40) b.spin = 40; else if (b.spin < -40) b.spin = -40;
      if (qk > 0 && b.touchGround && rand(w) < qk * 0.03) b.vy -= 120 + 220 * rand(w); // the shaking ground makes the ball hop
      if (outOfPlay(A, b)) b.outT += dt; else b.outT = 0;
      if (A.type !== 'bomb' && b.vx * b.vx + b.vy * b.vy < STILL_SPEED * STILL_SPEED) b.stillT += dt; else b.stillT = 0;
      if (b.outT > OUT_TIME || b.stillT > STILL_TIME || !(Math.abs(b.x) < 1e6 && Math.abs(b.y) < 1e6)) {
        var rx = W / 2 + (nb > 1 ? (bi === 0 ? -1 : 1) * twoBallGap(A) : 0);
        placeBall(b, rx, 150);
        if (w.events) w.events.push({ t: 'respawn', x: rx, y: 150 });
      }
    }
    for (i = 0; i < 4; i++) {
      p = pl[i];
      if (p.active && !(Math.abs(p.x) < 1e6 && Math.abs(p.y) < 1e6 && Math.abs(p.a) < 10)) {
        p.x = p.team === 0 ? 300 : W - 300; p.y = GROUND - COM_H * p.sc; p.vx = p.vy = p.w = 0; p.a = 0;
      }
    }
    updateItems(w, dt);
    return scoreCheck(w);
  }

  // the ball is out of play on top of a goal, behind a backboard or behind a goal post (e.g. stuck behind a
  // basketball pole); anywhere else, including half over the goal line, only lying still untouched for STILL_TIME
  // seconds brings it back to the middle
  function outOfPlay(A, b) {
    var edge;
    if (A.type === 'goal') return (b.x < A.goalD || b.x > W - A.goalD) && b.y < A.goalTop;
    if (A.type === 'hoop') edge = A.boardX;
    else if (A.type === 'posts') edge = A.postX;
    else return false;
    return b.x < edge || b.x > W - edge;
  }
  // a basket from beyond the far line (the scoring side touched the ball last, out there): 2 points
  function farShot(A, b, team) {
    if (!(A.farX > 0) || b.lastTeam !== team) return false;
    return (team === 1 ? b.lastX : W - b.lastX) >= A.farX;
  }
  // a dunk: the scoring side's hand put it in from over the rim, a moment ago
  function isDunk(w, b, team) {
    var A = w.arena;
    if (A.type !== 'hoop' || b.lastTeam !== team || b.lastKind !== 'hand' || w.time - b.touchT[team] > DUNK_T) return false;
    var x = team === 1 ? b.lastX : W - b.lastX;
    return b.lastY < A.rimY + 5 && x > A.boardX && x < A.rimFront + DUNK_X;
  }
  // who scores this step (team or -1); also fills w.credit (player id or -1) and w.scoreBall
  function scoreCheck(w) {
    var A = w.arena, i, b;
    if (w.noScore || A.noGoal) return -1;
    if (A.type === 'bomb') {
      w.bombT -= DT;
      if (w.bombT <= 0) {
        b = w.balls[0];
        var team = b.x < W / 2 ? 1 : 0;
        w.scoreBall = 0; w.credit = b.lastBy[team];
        if (w.events) w.events.push({ t: 'explode', x: b.x, y: b.y });
        return team;
      }
      return -1;
    }
    for (i = 0; i < w.balls.length; i++) {
      b = w.balls[i];
      var s = checkScore(A, b);
      if (s >= 0) {
        w.scoreBall = i; w.credit = b.lastBy[s]; w.scorePts = farShot(A, b, s) ? 2 : 1;
        if (w.events && A.type === 'hoop') w.events.push({ t: 'swish', x: b.x, y: b.y, team: s, v: Math.round(Math.abs(b.vy)) });
        return s;
      }
    }
    return -1;
  }

  // ---- cloning for look-ahead ----
  function copyPlayer(d, s) {
    d.x = s.x; d.y = s.y; d.vx = s.vx; d.vy = s.vy; d.a = s.a; d.w = s.w;
    d.leg = s.leg; d.legW = s.legW; d.phase = s.phase; d.prev = s.prev; d.press = s.press;
    d.gT = s.gT; d.cT = s.cT; d.jumpCd = s.jumpCd; d.jumpT = s.jumpT; d.jumpKeep = s.jumpKeep; d.popT = s.popT; d.downT = s.downT; d.riseT = s.riseT; d.upHop = s.upHop; d.air = s.air; d.slide = s.slide;
    d.holdT = s.holdT; d.idleT = s.idleT; d.crouch = s.crouch; d.leanOnce = s.leanOnce; d.tireT = s.tireT;
    d.active = s.active; d.role = s.role; d.baseSc = s.baseSc;
    if (d.sc !== s.sc || d.arm !== s.arm) { d.arm = s.arm; setScale(d, s.sc); }
  }
  function copyBall(a, b) {
    a.x = b.x; a.y = b.y; a.vx = b.vx; a.vy = b.vy; a.ang = b.ang; a.spin = b.spin; a.outT = b.outT; a.stillT = b.stillT; a.over = b.over;
    a.lastBy[0] = b.lastBy[0]; a.lastBy[1] = b.lastBy[1]; a.touchT[0] = b.touchT[0]; a.touchT[1] = b.touchT[1];
    a.prevX = b.prevX; a.prevY = b.prevY; a.touchGround = b.touchGround; a.lastTeam = b.lastTeam;
    a.lastKind = b.lastKind; a.lastAng = b.lastAng; a.lastX = b.lastX; a.lastY = b.lastY; a.lastPid = b.lastPid; a.lastAir = b.lastAir; a.lastLeg = b.lastLeg;
    a.objT = b.objT;
  }
  function copyWorld(d, s) {
    d.time = s.time; d.arena = s.arena; d.settings = s.settings; d.seed = s.seed;
    for (var i = 0; i < 4; i++) copyPlayer(d.players[i], s.players[i]);
    while (d.balls.length < s.balls.length) d.balls.push(makeBall());
    d.balls.length = s.balls.length;
    for (i = 0; i < s.balls.length; i++) copyBall(d.balls[i], s.balls[i]);
    d.ball = d.balls[0];
    var a = d.item, c = s.item;
    a.on = c.on; a.x = c.x; a.y = c.y; a.type = c.type; a.life = c.life; a.landed = c.landed;
    var f = d.fx, g = s.fx;
    f.kick[0] = g.kick[0]; f.kick[1] = g.kick[1]; f.shield[0] = g.shield[0]; f.shield[1] = g.shield[1];
    f.freeze[0] = g.freeze[0]; f.freeze[1] = g.freeze[1]; f.magnetT = g.magnetT; f.magnetId = g.magnetId;
    for (i = 0; i < 4; i++) f.big[i] = g.big[i];
    d.itemT = s.itemT; d.bombT = s.bombT;
    for (i = 0; i < 6; i++) { d.stick[i] = s.stick ? s.stick[i] : 0; d.side[i] = s.side ? s.side[i] : 0; }
    var h = d.hz, k = s.hz;
    h.quakeT = k.quakeT; h.quakeDur = k.quakeDur; h.rainT = k.rainT || 0; h.rainDur = k.rainDur || 0; h.torT = k.torT; h.torDur = k.torDur; h.torX0 = k.torX0; h.torX = k.torX;
    for (i = 0; i < 4; i++) h.stun[i] = k.stun[i];
    h.craters.length = 0;
    if (k.craters.length) {
      var pool = h._pool || (h._pool = []);
      for (i = 0; i < k.craters.length; i++) {
        var c0 = k.craters[i], c1 = pool[i] || (pool[i] = { x: 0, r: 0, d: 0, t: 0 });
        c1.x = c0.x; c1.r = c0.r; c1.d = c0.d; c1.t = c0.t;
        h.craters.push(c1);
      }
    }
    d.credit = -1; d.scoreBall = 0; d.scorePts = 1;
    return d;
  }
  function emptyWorld() {
    var w = { time: 0, arena: null, settings: null, seed: 1,
      players: [makePlayer(0, 0, 0), makePlayer(0, 1, 1), makePlayer(1, 0, 2), makePlayer(1, 1, 3)],
      balls: [makeBall()], events: null, item: makeItem(), fx: makeFx(), hz: makeHz(), itemT: 0, bombT: 0,
      credit: -1, scoreBall: 0, scorePts: 1, stick: new Float64Array(6), side: new Int8Array(6) };
    w.ball = w.balls[0];
    return w;
  }

  // Ball-only flight prediction (ignores players). Returns {team, t} of the first score or null.
  var fb = makeBall(), tmpFut = { team: 0, t: 0, x: 0, y: 0 };
  function ballFutureInto(A, b, seconds, out) {
    if (A.type === 'bomb') return null;
    fb.x = b.x; fb.y = b.y; fb.vx = b.vx; fb.vy = b.vy; fb.ang = b.ang; fb.spin = b.spin; fb.over = b.over === undefined ? -1 : b.over;
    var P = A.P, n = Math.round(seconds / DT), drag;
    for (var k = 0; k < n; k++) {
      fb.prevX = fb.x; fb.prevY = fb.y;
      fb.vy += P.gBall * DT;
      drag = 1 - P.ballDrag * DT;
      fb.vx *= drag; fb.vy *= drag;
      fb.x += fb.vx * DT; fb.y += fb.vy * DT;
      fb.ang += fb.spin * DT;
      fb.touchGround = false;
      ballStatic(A, fb, null, true, null);
      var sc = checkScore(A, fb);
      if (sc >= 0) {
        if (out) { out.team = sc; out.t = k * DT; out.x = fb.x; out.y = fb.y; return out; }
        return { team: sc, t: k * DT, x: fb.x, y: fb.y };
      }
      if (fb.touchGround && Math.abs(fb.vy) < 1 && Math.abs(fb.vx) < 20) break;
    }
    return null;
  }
  function ballFuture(A, b, seconds) { return ballFutureInto(A, b, seconds, null); }

  // How far the ball (centre) is from counting as a point for `team` right now, in px (0 = it would count). Measured
  // where a small change would have made it count, never after it has gone past (a ball dropping onto the roof of
  // the goal, or rising into the ring from below, is not close):
  //  goal  - over the bar: its height above the bar where it crosses the goal line (or in front of the line);
  //          under the bar: how far it is from being all over the line (a ball rolling to a stop on it);
  //          off the end of the crossbar: one ball radius
  //  hoop  - coming down at the rim's height: how far in front of the rim (behind the board never counts)
  //  posts - under the bar: how far under it where it crosses the post line; off a post: from the post
  // (uses prevX / prevY: the position one step before)
  function scoreGap(A, b, team) {
    var R = A.P.ballR, x = team === 1 ? b.x : W - b.x, px = team === 1 ? b.prevX : W - b.prevX, d, pd, top;
    switch (A.type) {
      case 'goal':
        d = x - A.goalD; pd = px - A.goalD; top = A.goalTop + 4; // d > 0: in front of the goal line
        var cy = b.y - A.goalTop;
        if (d * d + cy * cy <= (R + 10) * (R + 10)) return R;
        if (b.y > top) return d > 2 * R || d < -R ? Infinity : Math.max(0, d + R);
        if (d >= 0) return d > 2 * R ? Infinity : Math.sqrt(d * d + (top - b.y) * (top - b.y));
        if (pd < 0) return Infinity; // over the roof
        return Math.max(0, top - (b.prevY + (b.y - b.prevY) * pd / (pd - d)));
      case 'hoop':
        if (b.vy <= 0 || x < A.boardX || b.prevY > A.rimY) return Infinity;
        d = Math.max(0, x - A.rimFront);
        var up = Math.max(0, A.rimY - b.y);
        return Math.sqrt(d * d + up * up);
      case 'posts':
        d = x - A.postX; pd = px - A.postX; top = A.barY - 4;
        if (d >= 0) return d > 2 * R ? Infinity : Math.sqrt(d * d + Math.pow(Math.max(0, b.y - top), 2));
        if (pd < 0) return Infinity; // gone past
        return Math.max(0, b.prevY + (b.y - b.prevY) * pd / (pd - d) - top);
    }
    return Infinity;
  }
  // The ball's own flight (as ballFuture) for `seconds`: whether it scores, and how close it comes to scoring for
  // `team` - { score: team or -1, gap: closest distance in px, t: when, x, y: where }. Not in the first 0.1 s (a ball
  // touched while it lies against the bar was not shot at the bar); and if the closest moment comes after `seconds`
  // (the flight is followed a little longer), the ball was still on its way: not known, no gap.
  var NEAR_MORE = 0.6, NEAR_FROM = 0.1;
  function ballNear(A, b, seconds, team, path) {
    var best = { score: -1, gap: Infinity, t: 0, x: b.x, y: b.y };
    if (A.type === 'bomb' || A.type === 'volley') return best;
    fb.x = b.x; fb.y = b.y; fb.vx = b.vx; fb.vy = b.vy; fb.ang = b.ang; fb.spin = b.spin; fb.over = b.over === undefined ? -1 : b.over;
    var P = A.P, n = Math.round((seconds + NEAR_MORE) / DT), k0 = Math.round(NEAR_FROM / DT), drag;
    for (var k = 0; k < n; k++) {
      fb.prevX = fb.x; fb.prevY = fb.y;
      fb.vy += P.gBall * DT;
      drag = 1 - P.ballDrag * DT;
      fb.vx *= drag; fb.vy *= drag;
      fb.x += fb.vx * DT; fb.y += fb.vy * DT;
      fb.ang += fb.spin * DT;
      fb.touchGround = false;
      ballStatic(A, fb, null, true, null);
      var sc = checkScore(A, fb);
      if (sc >= 0) { best.score = sc; if (sc === team) { best.gap = 0; best.t = k * DT; best.x = fb.x; best.y = fb.y; } return best; }
      // (goals and posts: only while the ball is still heading for them)
      var toward = team === 1 ? -fb.vx : fb.vx;
      var g = k >= k0 && (A.type === 'hoop' || toward > 100) ? scoreGap(A, fb, team) : Infinity;
      if (path && k % 4 === 0) path.push(Math.round(fb.x), Math.round(fb.y)); // (for the tests: where it would fly)
      if (g < best.gap) { best.gap = g; best.t = k * DT; best.x = fb.x; best.y = fb.y; }
      if (fb.touchGround && Math.abs(fb.vy) < 1 && Math.abs(fb.vx) < 20) break;
    }
    if (best.t > seconds) best.gap = Infinity;
    return best;
  }

  // ---- bot ----
  // candidates: [delay, duration] of a button press relative to now; [-1, 0] = don't press
  var LEVELS = {
    easy: { period: 0.3, horizon: 0.45, mistake: 0.45, oppModels: 1, iters: 2, smart: 0.35,
      cands: [[-1, 0], [0, 0.15], [0, 0.4], [0.2, 0.2]] },
    normal: { period: 0.12, horizon: 0.7, mistake: 0.15, oppModels: 1, iters: 2, smart: 0.75,
      cands: [[-1, 0], [0, 0.08], [0, 0.2], [0, 0.45], [0.15, 0.2], [0.3, 0.25]] },
    hard: { period: 0.067, horizon: 0.9, mistake: 0, oppModels: 2, iters: 2, smart: 1,
      cands: [[-1, 0], [0, 0.06], [0, 0.15], [0, 0.3], [0, 0.6], [0.1, 0.2], [0.25, 0.25]] },
    // same as hard with a single opponent model: used automatically on slow devices
    hardLite: { period: 0.067, horizon: 0.9, mistake: 0, oppModels: 1, iters: 2, smart: 1,
      cands: [[-1, 0], [0, 0.06], [0, 0.15], [0, 0.3], [0, 0.6], [0.1, 0.2], [0.25, 0.25]] }
  };
  var PAIR_K = [[-1, 0, 1, 2], [0, -1, 3, 4], [1, 3, -1, 5], [2, 4, 5, -1]];
  var ESC_NORMAL = [[0.38, 0.25], [0.04, 0.45]];
  var ESC_HARD_LEAN = [[0.38, 0.22], [0.14, 0.45]];
  var ESC_HARD_JAM = [[0.04, 0.45], [0.35, 0.22]];

  var NO_PRESS = [-1, 0];
  // bicycle kicks: when the ball is in the air near one of its players (standing in the half it attacks), a bot now and
  // then (per planning, by level) also tries long holds - a jump, then turning over in the air - looking further
  // ahead; it goes for one only if its look ahead really ends in a bicycle kick sending the ball toward the other goal,
  // and then holds on to the end of it (rare: the ball has to be just right)
  // (the holds that turn into bicycle kicks: a little wait, then 0.9 - 1 s; chance per planning: hard bots plan
  // every 0.067 s, easy ones every 0.3 s)
  var BIKE_CANDS = [], BIKE_HORIZON = 1.25;
  [0, 0.05, 0.1, 0.15, 0.2].forEach(function (d) { BIKE_CANDS.push([d, 0.9], [d, 1.0]); });
  var BIKE_CHANCE = { easy: 0.1, normal: 0.15, hard: 0.3, hardLite: 0.3 };
  function pressAt(c, t) { return c[0] >= 0 && t >= c[0] && t < c[0] + c[1]; }
  function clamp1(v) { return v > 1 ? 1 : (v < -1 ? -1 : v); }

  function mapPotential(sim, b, team) {
    var A = sim.arena, d = team === 0 ? 1 : -1;
    var xr = d * (b.x - W / 2) / (W / 2);
    var vr = clamp1(d * b.vx / 1500);
    var hgt = (GROUND - b.y) / 450; if (hgt < 0) hgt = 0; else if (hgt > 1.2) hgt = 1.2;
    switch (A.type) {
      case 'hoop': {
        var hx = team === 0 ? W - (A.boardX + A.rimFront) / 2 : (A.boardX + A.rimFront) / 2;
        var near = 1 - Math.abs(b.x - hx) / 800; if (near < 0) near = 0;
        return 0.55 * xr + 0.2 * vr + 0.55 * hgt * near;
      }
      case 'posts':
        return 0.75 * xr + 0.3 * vr + (xr > 0.3 ? 0.35 * hgt * (vr > 0 ? 1 : 0.4) : 0);
      case 'volley': {
        var side = xr > 0 ? 1 : -1;
        var low = (b.y - (GROUND - 320)) / 320; if (low < 0) low = 0; else if (low > 1) low = 1;
        return 0.45 * side + 0.2 * vr + (side < 0 ? -0.6 * low * (b.vy > 0 ? 1 : 0.5) : 0.4 * low);
      }
      case 'bomb': {
        // the closer the fuse is to the end, the more it matters which side the bomb is on
        var urg = 1 + 2 * (1 - Math.min(1, sim.bombT / A.bombTime));
        return (0.5 * (xr > 0 ? 1 : -1) + 0.4 * xr + 0.25 * vr) * urg;
      }
      default:
        return 0.8 * xr + 0.3 * vr;
    }
  }

  function evaluate(sim, team, slot, smart) {
    var A = sim.arena, pl = sim.players, d = team === 0 ? 1 : -1, v = 0, i, j, p;
    var sm = smart === undefined ? 1 : smart;
    var b = sim.balls[0];
    for (var bi = 0; bi < sim.balls.length; bi++) {
      var bb = sim.balls[bi], k = bi === 0 ? 1 : 0.6;
      v += k * 400 * mapPotential(sim, bb, team);
      var fut = ballFutureInto(A, bb, A.futureT, tmpFut);
      if (fut) {
        if (fut.team === team) v += k * 2600 * (1 - 0.35 * fut.t);
        else v -= k * 3200 * (1 - 0.35 * fut.t);
      }
    }
    if (sim.balls.length > 1) {
      // pick whichever ball is closer to our side or more urgent for positioning
      var b1 = sim.balls[1];
      if (d * (b1.x - b.x) < -120) b = b1;
    }
    // in 4-player solo mode a bot also wants to be the one who touched the ball last
    if (slot >= 0 && b.lastBy[team] === slot) v += 40;
    var wallL = Math.max(A.wallX || 0, A.goalD || 0);
    var bx = b.x;
    if (A.split && d * (b.x - W / 2) > 180 && d * b.vx >= -80) bx = team === 0 ? W / 2 - 120 : W / 2 + 120;
    var myBest = 1e9, opBest = 1e9;
    for (i = 0; i < 4; i++) {
      p = pl[i];
      if (!p.active) continue;
      var dist = Math.abs(p.x - bx) + 0.5 * Math.abs(p.y - b.y);
      if (p.team === team) {
        v += 18 * Math.cos(p.a);
        if (sm > 0 && Math.abs(p.a) > 1.1 && p.gT > 0.2) v -= 6 * sm;
        if (d * (b.x - p.x) > 0) {
          v += 28;
          if (sm > 0 && !A.split && d * (b.x - W / 2) < -60) v += 16 * sm;
        }
        if (slot < 0 || p.id === slot) {
          if (dist < myBest) myBest = dist;
          if (sm > 0) {
            if (((p.blk & 1) && b.x < p.x - 20) || ((p.blk & 2) && b.x > p.x + 20)) v -= 28 * sm;
            var blockPen = 0, pinPen = 0, stickPen = 0, contestBonus = 0;
            var toBX = b.x - p.x;
            for (j = 0; j < 4; j++) {
              var q = pl[j];
              if (!q.active || j === i) continue;
              var avgSc = (p.sc + q.sc) * 0.5;
              var dxQ = q.x - p.x, dyQ = q.y - p.y;
              var st = sim.stick ? sim.stick[PAIR_K[i][j]] : 0;
              if (q.team !== team) {
                if (q.crouch > 0.5 && b.y < GROUND - 120 && d * b.vx > 150) v += 16 * sm;
                // opponent standing directly between this player and the ball: reward jumping clear over them
                // (ignore crouched stationary opponents unless physically stuck so bot lines up lofted shots)
                if (!A.split && (q.crouch <= 0.5 || st > 0.15) && Math.abs(toBX) > 25 && dxQ * toBX > 0 &&
                    Math.abs(dxQ) < Math.min(Math.abs(toBX) + 25, 105 * avgSc) && q.y > p.y - 90 * avgSc) {
                  var vert = (85 * avgSc - dyQ) / (110 * avgSc);
                  if (vert > 0) {
                    var bp = 40 * sm * (vert > 1 ? 1 : vert);
                    if (bp > blockPen) blockPen = bp;
                  }
                }
                // pinned against wall, backboard, or goal by a close opponent on the field side
                if (!A.split && (q.crouch <= 0.5 || st > 0.12) && Math.abs(dxQ) < 95 * avgSc && Math.abs(dyQ) < 90 * avgSc) {
                  var pinL = p.x < wallL + 58 * p.sc && dxQ > 0;
                  var pinR = p.x > W - wallL - 58 * p.sc && dxQ < 0;
                  if (pinL || pinR) pinPen = Math.max(pinPen, 42 * sm);
                  // aerial 50-50 contest when fighting closely under an airborne ball
                  if (q.crouch <= 0.5 && Math.abs(toBX) < 200 && b.y < GROUND - 100) {
                    var cb = dyQ * 0.22;
                    if (cb > 24) cb = 24; else if (cb < -15) cb = -15;
                    if (cb * sm > contestBonus) contestBonus = cb * sm;
                  }
                }
                if (st > 0.2 && (Math.abs(p.a) > 0.55 || blockPen > 0 || pinPen > 0)) {
                  var sp = 24 * sm * Math.min(1, st / 0.5);
                  if (sp > stickPen) stickPen = sp;
                }
              } else if (st > 0.18 && Math.abs(dxQ) < 65 * avgSc) {
                var msp = 16 * sm * Math.min(1, st / 0.45);
                if (msp > stickPen) stickPen = msp;
              }
            }
            v += contestBonus - blockPen - pinPen - stickPen;
          }
        }
      } else if (dist < opBest) opBest = dist;
    }
    var adv = (opBest - myBest) * 0.1;
    if (adv > 50) adv = 50; else if (adv < -50) adv = -50;
    return v + adv;
  }

  // The bot plans by simulating the real physics ahead for a handful of button
  // press patterns and picking the best outcome. Planning is spread over several
  // physics steps (from a state predicted for the moment the plan takes effect)
  // so a single frame never has to run every rollout.
  // slot < 0: the bot presses for its whole team; otherwise it drives one player.
  function Bot(team, level, seed, slot) {
    this.team = team;
    this.slot = slot === undefined ? -1 : slot;
    this.extraMistake = 0;
    this.setLevel(level);
    this.sim = emptyWorld();
    this.base = emptyWorld();
    this.seed = (seed >>> 0) || 777;
    this.press = [false, false, false, false];
    this.prevs = [false, false, false, false];
    this.oppClose = [0, 0, 0, 0];
    this.candsBuf = [];
    this.jobObj = { applyAt: 0, i: 0, total: 0, per: 0, cands: this.candsBuf, nBase: 0, vals: new Float64Array(32), best: -1e18, bestC: NO_PRESS, bike: null, bikeV: -1e18 };
    this.reset();
  }
  Bot.prototype.setLevel = function (level) {
    this.level = LEVELS[level] ? level : 'hard';
    this.cfg = LEVELS[this.level];
    this.job = null;
  };
  Bot.prototype.rand = function () {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  };
  Bot.prototype.reset = function () { this.plan = NO_PRESS; this.planT = 0; this.job = null; this.bikeUntil = -1; this.bikes = 0; };
  Bot.prototype.mine = function (i) { return this.slot < 0 ? this.base.players[i].team === this.team : i === this.slot; };
  // inputs for every player at time t of a rollout
  Bot.prototype.inputs = function (cand, t, oppModel) {
    var pr = this.press, pl = this.base.players, cfg = this.cfg;
    for (var i = 0; i < 4; i++) {
      if (this.mine(i)) pr[i] = pressAt(cand, t);
      else if (pl[i].team === this.team) pr[i] = t < 0.1 && this.prevs[i];
      // (v4.6: an opponent down on bent knees from standing still is taken to stay still - shots over his head are worth
      // trying; once he presses he is up again and is expected to react as ever)
      else if (pl[i].crouch > 0.5 || this.base.fx.freeze[pl[i].team] > 0 || this.base.hz.stun[i] > 0) {
        pr[i] = t < 0.1 && this.prevs[i];
      } else if (oppModel > 0) {
        if (this.prevs[i] && pl[i].cT > 0.12 && t < 0.22) pr[i] = true;
        else if (this.oppClose[i] > 0 && pl[i].cT < 0.14 && pl[i].jumpCd <= 0.12) pr[i] = t >= 0.05 && t < 0.28;
        else pr[i] = t >= 0.12 && t < 0.35;
      } else if (cfg.oppModels === 1 && cfg.smart >= 0.7 && this.oppClose[i] > 0 && pl[i].cT < 0.14 && pl[i].jumpCd <= 0.12) {
        pr[i] = cfg.smart >= 0.95 ? (t >= 0.08 && t < 0.30) : (t >= 0.15 && t < 0.34);
      } else {
        pr[i] = t < 0.1 && this.prevs[i];
      }
    }
    return pr;
  };
  // bike: a long hold for a bicycle kick - looked at further ahead, and worth something only if it gets one
  Bot.prototype.rollout = function (cand, oppModel, bike) {
    var sim = copyWorld(this.sim, this.base);
    var team = this.team, n = Math.round((bike ? BIKE_HORIZON : this.cfg.horizon) / DT), d = team === 0 ? 1 : -1, b = sim.balls[0], got = false;
    var sm = this.cfg.smart;
    for (var k = 0; k < n; k++) {
      var sc = stepPlayers(sim, this.inputs(cand, k * DT, oppModel), 1, true);
      if (bike && !got && b.touchT[team] > this.base.time && isBicycle(b, team) && (this.slot < 0 || b.lastPid === this.slot)) got = d * b.vx > 0;
      if (sc >= 0) {
        var bonus = this.slot >= 0 && sc === team && sim.credit === this.slot ? 300 : 0;
        if (bike && !got) return -1e9;
        return sc === team ? 9000 - k * 6 + bonus : -10000 + k * 6;
      }
    }
    if (bike) return got ? evaluate(sim, team, this.slot, sm) : -1e9;
    return evaluate(sim, team, this.slot, sm);
  };
  // the ball in the air near one of its players standing in the half it attacks: a chance for a bicycle kick?
  Bot.prototype.bikeChance = function (world) {
    var b = world.balls[0], d = this.team === 0 ? 1 : -1;
    if (!b || world.arena.type === 'bomb' || world.arena.type === 'volley') return false;
    var h = GROUND - b.y;
    if (h < 60 || h > 650 || d * (b.x - W / 2) < -100) return false;
    for (var i = 0; i < 4; i++) {
      var p = world.players[i];
      if (!this.mine(i) || !p.active || p.gT > 0.07 || Math.abs(p.a) > 0.5 || Math.abs(b.x - p.x) > 240) continue;
      return this.rand() < (BIKE_CHANCE[this.level] || 0);
    }
    return false;
  };
  Bot.prototype.startJob = function (world) {
    var cfg = this.cfg, i, j;
    var K = Math.max(1, Math.round(cfg.period / DT));
    var base = copyWorld(this.base, world);
    for (i = 0; i < 4; i++) this.prevs[i] = world.players[i].prev;
    // predict the state at the moment the new plan will take over
    var pr = this.press;
    for (var k = 0; k < K; k++) {
      var me = pressAt(this.plan, base.time - this.planT);
      for (i = 0; i < 4; i++) pr[i] = this.mine(i) ? me : this.prevs[i];
      if (stepPlayers(base, pr) >= 0) break;
    }
    // inspect close player-player contacts & ball contests in predicted base state
    var b = base.balls[0], pl = base.players, A = base.arena;
    var wallL = Math.max(A.wallX || 0, A.goalD || 0);
    var jammed = false, leanBlocked = false;
    for (i = 0; i < 4; i++) {
      this.oppClose[i] = 0;
      var q = pl[i];
      if (!q.active || q.team === this.team) continue;
      var isCrouch = q.crouch > 0.5;
      if (!isCrouch && b && Math.abs(q.x - b.x) < 135 && Math.abs(q.y - b.y) < 175) this.oppClose[i] = 1;
      for (j = 0; j < 4; j++) {
        if (!this.mine(j) || !pl[j].active) continue;
        var mp = pl[j], avgSc = (mp.sc + q.sc) * 0.5;
        var st = base.stick ? base.stick[PAIR_K[j][i]] : 0;
        var dx = q.x - mp.x, dy = q.y - mp.y;
        if (st > 0.08 || (!isCrouch && Math.abs(dx) < 100 * avgSc && Math.abs(dy) < 105 * avgSc)) {
          if (!isCrouch) this.oppClose[i] = 2;
          jammed = true;
          if (dx * mp.f > 0 && mp.a * mp.f > 0.03) leanBlocked = true;
        }
        if ((mp.x < wallL + 60 * mp.sc || mp.x > W - wallL - 60 * mp.sc) && Math.abs(dx) < 95 * avgSc) jammed = true;
      }
    }
    var buf = this.candsBuf;
    buf.length = 0;
    for (i = 0; i < cfg.cands.length; i++) buf.push(cfg.cands[i]);
    if (jammed && cfg.smart >= 0.7) {
      var esc = cfg.smart >= 0.95 ? (leanBlocked ? ESC_HARD_LEAN : ESC_HARD_JAM) : ESC_NORMAL;
      for (i = 0; i < esc.length; i++) buf.push(esc[i]);
    }
    var nBase = buf.length;
    if (this.bikeChance(world)) for (i = 0; i < BIKE_CANDS.length; i++) buf.push(BIKE_CANDS[i]);
    var total = buf.length * cfg.oppModels;
    var jObj = this.jobObj;
    if (jObj.vals.length < buf.length) jObj.vals = new Float64Array(buf.length);
    jObj.applyAt = world.time + K * DT; jObj.i = 0; jObj.total = total; jObj.per = Math.ceil(total / K);
    jObj.cands = buf; jObj.nBase = nBase; jObj.best = -1e18; jObj.bestC = cfg.cands[0]; jObj.bike = null; jObj.bikeV = -1e18;
    this.job = jObj;
  };
  Bot.prototype.work = function () {
    var cfg = this.cfg, job = this.job, nm = cfg.oppModels;
    var ci = Math.floor(job.i / nm), om = job.i % nm, c = job.cands[ci], bike = ci >= job.nBase;
    var v = this.rollout(c, om, bike);
    if (om === 0) job.vals[ci] = v;
    else { var v0 = job.vals[ci]; v = 0.6 * Math.min(v0, v) + 0.4 * (v0 + v) / 2; }
    job.i++;
    if (om === nm - 1) {
      if (c[0] >= 0) v -= 4; // tiny cost for pressing: don't waste jumps
      if (bike) { if (v > -1e8 && (!job.bike || v > job.bikeV)) { job.bike = c; job.bikeV = v; } }
      else if (v > job.best) { job.best = v; job.bestC = c; }
    }
  };
  Bot.prototype.update = function (world) {
    // going for a bicycle kick: holds on to the end of it
    if (world.time < this.bikeUntil) return pressAt(this.plan, world.time - this.planT);
    if (!this.job) this.startJob(world);
    var job = this.job;
    for (var n = 0; n < job.per && job.i < job.total; n++) this.work();
    if (world.time >= job.applyAt - 1e-9) {
      while (job.i < job.total) this.work();
      var c = job.bestC, mistake = this.cfg.mistake + this.extraMistake;
      // a bicycle kick it can see working: it goes for it (not when an ordinary press scores for sure)
      var bike = !!job.bike && job.best < 8000;
      if (bike) c = job.bike;
      else if (mistake > 0 && this.rand() < mistake) c = this.cfg.cands[Math.floor(this.rand() * this.cfg.cands.length)];
      this.plan = c; this.planT = job.applyAt; this.lastValue = job.best;
      if (bike) { this.bikeUntil = job.applyAt + c[0] + c[1]; this.bikes++; }
      this.job = null;
    }
    return pressAt(this.plan, world.time - this.planT);
  };

  return {
    W: W, H: H, GROUND: GROUND, DT: DT, GOAL_MAX: GOAL_MAX, COM_H: COM_H, HIP_H: HIP_H, SHOULDER_H: SHOULDER_H,
    BODY: BODY, LEG: LEG, NB: NB, NS: NS, RAD: RAD, LEG_REST: LEG_REST, LEG_KICK: LEG_KICK, BOMB_TIME: BOMB_TIME,
    HOLD_TIRE: HOLD_TIRE, HOLD_MAX: HOLD_MAX, IDLE_T: IDLE_T, IDLE_SINK: IDLE_SINK, CROUCH_D: CROUCH_D,
    MAPS: MAPS, MAP_BY_ID: MAP_BY_ID, DEFAULT_SETTINGS: DEFAULT_SETTINGS, LEVELS: LEVELS,
    MODS: MODS, modsFor: modsFor, ITEMS: ITEMS, itemsFor: itemsFor,
    normMap: normMap, registerMap: registerMap, shareCode: shareCode, readCode: readCode, unregisterMap: unregisterMap, placeObjs: placeObjs, boxSeg: boxSeg, LIMITS: LIMITS, OBJ_LIMITS: OBJ_LIMITS,
    CUSTOM_TYPES: CUSTOM_TYPES, BALL_LOOKS: BALL_LOOKS, DECOS: DECOS, SKY_DECOS: SKY_DECOS, GEARS: GEARS, OBJ_KINDS: OBJ_KINDS, OBJ_MOVES: OBJ_MOVES, MAX_OBJS: MAX_OBJS, TYPE_DIMS: TYPE_DIMS,
    TOR_R: TOR_R, TOR_TOP: TOR_TOP, STUN_TIME: STUN_TIME, CRATER_TIME: CRATER_TIME, STILL_TIME: STILL_TIME, OUT_TIME: OUT_TIME,
    startQuake: startQuake, startRain: startRain, rainLevel: rainLevel, startTornado: startTornado, strike: strike, quakeLevel: quakeLevel, torPull: torPull,
    groundAt: groundAt, craterDepth: craterDepth, isBicycle: isBicycle, isDunk: isDunk, farShot: farShot,
    ARM_H: ARM_H, ARM: ARM, ARM_REST: ARM_REST, ARM_UP: ARM_UP,
    buildArena: buildArena, twoBallGap: twoBallGap, createWorld: createWorld, resetRound: resetRound, step: step, stepPlayers: stepPlayers,
    shapes: shapes, setScale: setScale, copyWorld: copyWorld, emptyWorld: emptyWorld, ballFuture: ballFuture, ballNear: ballNear, scoreGap: scoreGap, rand: rand,
    Bot: Bot
  };
});
