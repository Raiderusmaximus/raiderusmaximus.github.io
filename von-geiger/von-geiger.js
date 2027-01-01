/* ============================================================
   VON GEIGER for the Villitech website
   He drops in, points at the characters box, and does his show
   on a click.
   If he waits too long he does a move by himself, a different
   one each time.
   Put the von-geiger folder next to index.html and add this line
   just above </body>:
   <script src="von-geiger/von-geiger.js" defer></script>
   ============================================================ */
(function () {
  "use strict";

  // ---------- things you can change ----------
  var POINT_AT  = ".buddy-box";     // what he points at
  var HEIGHT    = 235;              // how tall he is on a computer
  var PHONE     = 150;              // how tall he is on a phone
  var SHOW_OFF  = 40;               // seconds of waiting before he does a move
  var VOLUME    = 0.7;              // 0 is silent, 1 is full

  // ---------- setup ----------
  var target = document.querySelector(POINT_AT);
  if (!target || !window.requestAnimationFrame) return;
  var here = document.currentScript.src.replace(/[^\/]*$/, "");
  var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  var css = document.createElement("style");
  css.textContent =
    "#vg-layer{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:40}" +
    "#vg-click{position:fixed;left:0;top:0;z-index:41;background:none;border:0;padding:0;cursor:pointer;border-radius:8px;-webkit-tap-highlight-color:transparent}" +
    "#vg-click:focus-visible{outline:2px solid #6fd8e3;outline-offset:4px}" +
    "#vg-plate{position:absolute;left:50%;bottom:-34px;transform:translateX(-50%);white-space:nowrap;font:500 11px Jost,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#e3c989;background:#0d141d;border:1px solid rgba(201,168,106,.55);padding:5px 12px;transition:color .4s,border-color .4s}" +
    "#vg-click:hover #vg-plate{border-color:#6fd8e3;color:#fff}" +
    "#vg-room{height:0}@media(max-width:820px){#vg-room{height:" + (PHONE * 1.3 + 60) + "px}}";
  document.head.appendChild(css);

  var canvas = document.createElement("canvas");
  canvas.id = "vg-layer"; canvas.setAttribute("aria-hidden", "true");
  var click = document.createElement("button");
  click.id = "vg-click"; click.type = "button"; click.hidden = true;
  click.setAttribute("aria-label", "Von Geiger, the Villitech robot. Click to watch his show, with sound.");
  click.innerHTML = '<span id="vg-plate">Click for a show</span>';
  var plate = click.firstChild;
  var room = document.createElement("div");       // space for him on a phone
  room.id = "vg-room"; target.parentNode.appendChild(room);
  document.body.appendChild(canvas); document.body.appendChild(click);
  var c = canvas.getContext("2d");

  // ---------- his pictures ----------
  // ax, ay is the spot each picture hangs from. k makes them all match in size.
  var K = 1 / 0.55;
  var ART = {
    point:   { ax: 390, ay: 1084, k: K },
    crouch:  { ax: 538, ay: 773,  k: K },
    launch:  { ax: 332, ay: 272,  k: K },
    landing: { ax: 357, ay: 792,  k: K },
    kata:    { ax: 525, ay: 831,  k: K },
    walk:    { ax: 444, ay: 838,  k: K, w: 495, h: 463, across: 6 },
    flip:    { ax: 366, ay: 473,  k: K / 0.8, w: 330, h: 417, across: 9 }
  };
  var names = Object.keys(ART), pics = {}, left = names.length;
  names.forEach(function (n) {
    var p = new Image();
    p.onload = function () { pics[n] = p; if (--left === 0) begin(); };
    p.src = here + n + ".webp";
  });

  // ---------- his sounds, only after a click ----------
  var audio = null, sounds = {}, playing = [];
  function wakeSound() {
    if (location.protocol === "file:") {        // testing from a folder on your PC
      ["step", "jump", "wall", "crash", "grunt", "kata"].forEach(function (n) { sounds[n] = here + n + ".mp3"; });
      return;
    }
    if (audio) { audio.resume(); return; }
    var A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    audio = new A();
    ["step", "jump", "wall", "crash", "grunt", "kata"].forEach(function (n) {
      fetch(here + n + ".mp3").then(function (r) { return r.arrayBuffer(); })
        .then(function (d) { return audio.decodeAudioData(d); })
        .then(function (b) { sounds[n] = b; }).catch(function () {});
    });
  }
  function play(n, loud) {
    if (!sounds[n] || !withSound) return;
    if (!audio) { var f = new Audio(sounds[n]); f.volume = Math.min(1, VOLUME * (loud || 1)); f.play().catch(function () {}); return; }
    var s = audio.createBufferSource(), g = audio.createGain();
    s.buffer = sounds[n]; g.gain.value = VOLUME * (loud || 1);
    s.connect(g); g.connect(audio.destination); s.start();
    playing.push(s);
  }
  function hush() {
    playing.forEach(function (s) { try { s.stop(); } catch (e) {} }); playing = [];
  }

  // ---------- where everything is ----------
  var W, H, sharp, size, homeX, ground, phone;
  function measure() {
    W = document.documentElement.clientWidth; H = window.innerHeight;
    phone = W <= 820;
    sharp = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.round(W * sharp), h = Math.round(H * sharp);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    size = (phone ? PHONE : HEIGHT) / 868;
    var b = target.getBoundingClientRect();
    if (phone) {
      homeX = W / 2 - 40 * size;
      ground = room.getBoundingClientRect().bottom - 44;
    } else {
      homeX = b.left - 14 - 538 * size;             // his finger almost touches the box
      ground = b.bottom;                            // he stands level with the bottom of it
      homeX = Math.max(330 * size, homeX);
    }
  }

  // ---------- drawing helpers ----------
  var bits = [], rings = [], trail = [], shake = 0, flash = 0;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function part(t, a, b) { return Math.max(0, Math.min(1, (t - a) / (b - a))); }
  function ease(p) { return p * p * (3 - 2 * p); }

  function art(g, n, x, y, o) {
    o = o || {};
    var a = ART[n], p = pics[n], s = size * a.k;
    g.save();
    g.globalAlpha *= o.see === undefined ? 1 : o.see;
    g.translate(x, y);
    if (o.turn) g.rotate(o.turn);
    if (o.mirror) g.scale(-1, 1);
    if (a.w) {
      var f = o.frame || 0;
      g.drawImage(p, (f % a.across) * a.w, Math.floor(f / a.across) * a.h, a.w, a.h,
        -a.ax * size, -a.ay * size, a.w * s, a.h * s);
    } else {
      g.drawImage(p, -a.ax * size, -a.ay * size, p.width * s, p.height * s);
    }
    g.restore();
  }

  function puff(x, y, push, up, tone) {
    bits.push({ kind: "smoke", x: x, y: y, vx: push, vy: -up, r: rnd(5, 11) * size * 3.6,
      life: rnd(0.6, 1.2), age: 0, tone: tone || "190,200,212" });
  }
  function dust(x, n) {
    for (var i = 0; i < n; i++) {
      var d = Math.random() < 0.5 ? -1 : 1;
      puff(x + d * rnd(10, 60) * size * 3, ground - 3, d * rnd(40, 260) * size * 3.6, rnd(4, 40), "150,160,172");
    }
  }
  function fire(x, y, dx, dy) {
    for (var i = 0; i < 4; i++) bits.push({ kind: "fire", x: x + rnd(-4, 4), y: y, vx: dx + rnd(-26, 26),
      vy: dy * rnd(0.7, 1.2), r: rnd(16, 30) * size * 1.6, life: rnd(0.16, 0.34), age: 0 });
  }
  function ink(x, y, n) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, 6.283), v = rnd(60, 420) * size * 3.4;
      bits.push({ kind: "ink", x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: rnd(1.2, 4),
        life: rnd(0.5, 1.1), age: 0 });
    }
  }
  function bolt(x1, y1, x2, y2) { bits.push({ kind: "bolt", p: jag(x1, y1, x2, y2), life: 0.11, age: 0 }); }
  function jag(x1, y1, x2, y2) {
    var p = [[x1, y1]], n = 7, w = Math.hypot(x2 - x1, y2 - y1) * 0.13;
    for (var i = 1; i < n; i++) p.push([x1 + (x2 - x1) * i / n + rnd(-w, w), y1 + (y2 - y1) * i / n + rnd(-w, w)]);
    p.push([x2, y2]); return p;
  }
  function drawBits(dt, behind) {
    bits = bits.filter(function (b) { return b.age < b.life; });
    bits.forEach(function (b) {
      if ((b.kind === "fire" || b.kind === "smoke") !== behind) return;
      b.age += dt; var q = Math.min(1, b.age / b.life);
      if (b.kind === "bolt") {
        c.save(); c.globalCompositeOperation = "lighter"; c.lineJoin = "round";
        [[7, "rgba(40,120,255,.35)"], [3, "rgba(110,200,255,.8)"], [1.2, "#fff"]].forEach(function (l) {
          c.lineWidth = l[0]; c.strokeStyle = l[1]; c.beginPath();
          b.p.forEach(function (s, i) { c[i ? "lineTo" : "moveTo"](s[0], s[1]); }); c.stroke();
        });
        c.restore(); return;
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.kind === "ink") b.vy += 620 * dt; else { b.vx *= 1 - 2.2 * dt; }
      var r = b.kind === "smoke" ? b.r * (1 + 2 * q) : b.kind === "fire" ? b.r * (1.1 - 0.8 * q) : b.r * (1 - q * 0.5);
      if (r <= 0) return;
      if (b.kind === "ink") {
        c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = 1 - q;
        c.fillStyle = "#58b8ff"; c.shadowColor = "#2f8cff"; c.shadowBlur = 8;
        c.beginPath(); c.arc(b.x, b.y, r, 0, 6.3); c.fill(); c.restore(); return;
      }
      var g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
      if (b.kind === "fire") {
        g.addColorStop(0, "rgba(255,255,255," + (1 - q) + ")"); g.addColorStop(0.35, "rgba(120,205,255," + 0.85 * (1 - q) + ")");
        g.addColorStop(1, "rgba(30,90,255,0)");
      } else {
        g.addColorStop(0, "rgba(" + b.tone + "," + 0.3 * (1 - q) + ")"); g.addColorStop(1, "rgba(" + b.tone + ",0)");
      }
      c.save(); if (b.kind === "fire") c.globalCompositeOperation = "lighter";
      c.fillStyle = g; c.beginPath(); c.arc(b.x, b.y, r, 0, 6.3); c.fill(); c.restore();
    });
  }
  function drawRings(dt) {
    rings = rings.filter(function (r) { return r.age < 0.6; });
    rings.forEach(function (r) {
      r.age += dt; var q = Math.min(1, r.age / 0.6), w = (60 + 620 * q) * size;
      c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = 1 - q; c.strokeStyle = "#7cc8ff";
      c.lineWidth = 3 * (1 - q) + 0.5; c.beginPath(); c.ellipse(r.x, ground, w, w * 0.13, 0, 0, 6.3); c.stroke(); c.restore();
    });
  }

  // ---------- the glowing V ----------
  function drawSign(x, y, t) {
    var since = t - 2.35; if (t < 0.55 || since > 0.14) return;
    var see = since < 0 ? 1 : 1 - since / 0.14, done = part(t, 0.55, 1.65), gear = part(t, 1.65, 2.15);
    var R = 215 * size, v = [[-0.52, -0.56], [0, 0.6], [0.52, -0.56]].map(function (q) { return [x + q[0] * R, y + q[1] * R]; });
    var one = Math.min(1, done * 2), two = Math.max(0, done * 2 - 1);
    var tip = two ? [v[1][0] + (v[2][0] - v[1][0]) * two, v[1][1] + (v[2][1] - v[1][1]) * two]
                  : [v[0][0] + (v[1][0] - v[0][0]) * one, v[0][1] + (v[1][1] - v[0][1]) * one];
    c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = c.lineJoin = "round"; c.globalAlpha = see * (0.88 + 0.12 * Math.sin(t * 40));
    [[26, "rgba(25,100,255,.16)"], [15, "rgba(45,140,255,.38)"], [7, "rgba(120,200,255,.95)"], [2.5, "#fff"]].forEach(function (l) {
      c.strokeStyle = l[1];
      c.lineWidth = l[0] * size * 3.3; c.beginPath(); c.moveTo(v[0][0], v[0][1]);
      if (two) c.lineTo(v[1][0], v[1][1]); else c.lineTo(tip[0], tip[1]); c.stroke();
      if (two) { c.lineWidth = l[0] * size * 1.9; c.beginPath(); c.moveTo(v[1][0], v[1][1]); c.lineTo(tip[0], tip[1]); c.stroke(); }
      if (gear) {
        c.lineWidth = l[0] * size * 1.4; c.beginPath(); c.arc(x, y, R, -1.571, -1.571 - 6.283 * gear, true); c.stroke();
        for (var i = 0; i < 16; i++) if (i / 16 < gear) {
          var a = -1.571 - i * 0.3927 + (t - 1.65) * 0.45;
          c.beginPath(); c.moveTo(x + Math.cos(a) * R * 1.03, y + Math.sin(a) * R * 1.03);
          c.lineTo(x + Math.cos(a) * R * 1.13, y + Math.sin(a) * R * 1.13); c.stroke();
        }
      }
    });
    if (done < 1) { ink(tip[0], tip[1], 1); c.fillStyle = "#fff"; c.shadowColor = "#6cc0ff"; c.shadowBlur = 22; c.beginPath(); c.arc(tip[0], tip[1], 4, 0, 6.3); c.fill(); }
    c.restore();
  }

  // ---------- his moves. Each one runs until it returns true ----------
  var x = 0, stride = 0, speed = 0, old = null, withSound = false, atX = 0;
  function strides(far, sound) {
    var before = Math.floor(stride * 2);
    stride += far / (287 * 1.93 * size);
    if (Math.floor(stride * 2) !== before) { play(sound || "step", 0.6); if (!phone) puff(x, ground, 0, 14); }
  }
  function walkFrame() { return Math.floor(((stride % 1) + 1) % 1 * 18) % 18; }
  function pose(n, px, py, o) {                // draw him, and remember him for the trail
    var now = { n: n, x: px, y: py, o: o || {} };
    if (now.o.trail && (!old || Math.hypot(px - old.x, py - old.y) > 125 * size)) {
      trail.push({ p: now, age: 0 }); old = { x: px, y: py };
    }
    art(c, n, px, py, now.o);
  }
  function drawTrail(dt) {
    trail = trail.filter(function (t) { return t.age < 0.9; });
    trail.forEach(function (t) {
      t.age += dt; var o = {}; for (var k in t.p.o) o[k] = t.p.o[k];
      o.see = 0.42 * Math.pow(1 - Math.min(1, t.age / 0.9), 1.4); art(c, t.p.n, t.p.x, t.p.y, o);
    });
  }
  function hit(at, power) { shake = power; flash = 1; rings.push({ x: at, age: 0 }); dust(at, 26); }

  var MOVES = {
    drop: function (t, m) {                    // how he arrives
      var p = part(t, 0, 0.55);
      if (p < 1) { pose("launch", x, -200 * size + (ground - 772 * size + 200 * size) * p * p, { trail: 1 }); return; }
      if (!m.hit) { m.hit = 1; hit(x, 1); play("crash", 0.8); }
      pose(t < 1.6 ? "landing" : "crouch", x, ground); return t > 1.95;
    },
    jump: function (t, m) {                    // the rocket jump, timed to jump.mp3
      if (!m.go) { m.go = 1; play("jump"); m.top = Math.min(1500, ground / size - 330); m.top = Math.max(820, m.top); }
      var h, y;
      if (t < 1.0) { if (t > 0.7) fire(x, ground - 120 * size, 0, 260); pose("crouch", x + (t > 0.7 ? rnd(-1, 1) : 0), ground); return; }
      if (t < 1.72) { h = 772 + (m.top - 772) * ease(part(t, 1, 1.72)); if (!m.up) { m.up = 1; dust(x, 20); shake = 0.6; } }
      else if (t < 2.55) h = m.top - 70 + 70 * Math.sin(Math.PI * part(t, 1.72, 2.55));
      else if (t < 2.93) h = m.top + (772 - m.top) * Math.pow(part(t, 2.55, 2.93), 2);
      else { if (!m.hit) { m.hit = 1; hit(x, 1.2); } pose(t < 4 ? "landing" : "crouch", x, ground); return t > 4.35; }
      y = ground - h * size;
      if (t >= 1.72 && t < 2.55) pose("flip", x, y, { frame: Math.floor(36 * ease(part(t, 1.72, 2.55))) % 36, trail: 1 });
      else { fire(x - 45 * size, y + 330 * size, 0, 340); fire(x + 45 * size, y + 330 * size, 0, 340); pose("launch", x, y, { trail: 1 }); }
    },
    run: function (t, m, dt) {                 // to the edge of the screen
      var stop = W - 185 * size;
      speed = Math.min(1240 * size, speed + 2100 * size * dt);
      var far = Math.max(0, Math.min(speed * dt, stop - x)); x += far; strides(far);
      pose("walk", x, ground, { frame: walkFrame(), turn: 0.16 * speed / (1240 * size), trail: 1 });
      if (x >= stop - 0.5) { speed = 0; return true; }
    },
    wall: function (t, m, dt) {                // up the wall, then he flips off it
      var C = 185, up = 235, far = phone ? 330 : 520, s = size;
      if (!m.go) { m.go = 1; play("wall"); }
      if (t < 0.26) {
        var p = t / 0.26; if (Math.random() < 0.7) bolt(x, ground - 60 * s, W, ground - rnd(0, 300) * s);
        pose("walk", W - C * s * (1 - p), ground - C * s * p, { frame: walkFrame(), turn: 0.16 - 1.73 * p, trail: 1 }); return;
      }
      if (t < 0.68) {
        var q = part(t, 0.26, 0.68), hi = C + up * q * (2 - q); strides(up * s * dt / 0.42, "step");
        if (!m.zap) { m.zap = 1; flash = 1; shake = 0.7; }
        if (Math.random() < 0.6) bolt(W - rnd(10, 40) * s, ground - hi * s, W - 1, ground - (hi + rnd(-160, 160)) * s);
        pose("walk", W, ground - hi * s, { frame: walkFrame(), turn: -1.571, trail: 1 }); return;
      }
      if (t < 1.63) {
        var f = part(t, 0.68, 1.63), h = (C + up) * (1 - f) + 430 * f + 4 * 230 * f * (1 - f);
        x = W - (250 + far * f) * s;
        pose("flip", x, ground - h * s, { frame: (72 - Math.floor(9 + 27 * Math.pow(f, 0.9))) % 36, trail: 1 }); return;
      }
      if (!m.hit) { m.hit = 1; hit(x, 1.2); play("crash", 0.8); }
      if (t > 2.1 && !m.grunt) { m.grunt = 1; play("grunt"); }
      pose(t < 2.7 ? "landing" : "crouch", x, ground); return t > 3.0;
    },
    kata: function (t, m) {                    // the V, timed to kata.mp3
      if (!m.go) { m.go = 1; play("kata"); }
      var sx = x - 545 * size, sy = ground - 790 * size, r = 250 * size;
      sx = Math.max(r + 4, sx); m.sx = sx;
      if (t > 2.35 && !m.pop) { m.pop = 1; ink(sx, sy, 90); shake = 0.7; flash = 0.8; rings.push({ x: x, age: 0 }); }
      pose("kata", x, ground);
      drawSign(sx, sy, t); return t > 4.2;
    },
    home: function (t, m, dt) {                // back to his spot
      var way = homeX > x ? 1 : -1, gap = Math.abs(homeX - x);
      if (gap < 3) { x = homeX; speed = 0; return true; }
      speed = Math.min(620 * size, speed + 900 * size * dt);
      var far = Math.min(gap, speed * dt); x += way * far; strides(far);
      pose("walk", x, ground, { frame: walkFrame(), mirror: way < 0 });
    }
  };

  // ---------- running the show ----------
  var plan = [], move = null, since = 0, waited = 0, clock = 0, last = 0, ready = false;
  function start(list, loud) { withSound = loud; plan = list.slice(); next(); }
  // A different move each time he gets tired of waiting, never the same one twice in a row
  var bag = [], lastOne = "";
  function actOut() {
    if (!bag.length) {
      bag = ["kata", "jump", "wall"].sort(function () { return Math.random() - 0.5; });
      if (bag[bag.length - 1] === lastOne) bag.reverse();
    }
    lastOne = bag.pop();
    return lastOne === "wall" ? ["run", "wall", "home"] : [lastOne, "home"];
  }
  function next() { var n = plan.shift(); move = n ? { name: n } : null; since = 0; old = null; if (!move) waited = 0; }

  click.addEventListener("click", function () {
    if (move) return;
    wakeSound(); waited = 0;
    // give the sounds a moment to load the first time
    var tries = 0;
    (function go() {
      if (audio && Object.keys(sounds).length < 6 && tries++ < 15) return setTimeout(go, 100);
      if (!move) start(["jump", "run", "wall", "kata", "home"], true);
    })();
  });

  function begin() {
    ready = true; measure(); x = homeX; click.hidden = false;
    if (calm) { requestAnimationFrame(frame); return; }
    (function look() {                            // he drops in when you scroll to him
      measure(); x = homeX;
      if (ground > H * 0.35 && ground < H + 60) { last = performance.now(); start(["drop"], false); requestAnimationFrame(frame); }
      else setTimeout(look, 150);
    })();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    if (!move && !bits.length && now - last < 32) return;      // rest easy while he waits
    last = now; clock += dt; measure();
    if (!move) x = homeX;
    var top = ground - 1100 * size, seen = ground > 0 && top < H;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
    if (!seen && !move) { click.style.visibility = "hidden"; waited = Math.min(waited, SHOW_OFF - 5); return; }
    shake = Math.max(0, shake - 3 * dt); flash = Math.max(0, flash - 3.5 * dt);
    c.setTransform(sharp, 0, 0, sharp, rnd(-1, 1) * shake * 7 * sharp, rnd(-1, 1) * shake * 7 * sharp);

    // his shadow keeps him on the ground
    c.save(); c.fillStyle = "rgba(0,0,0,.45)"; c.beginPath();
    c.ellipse(x, ground - 2, 330 * size, 26 * size, 0, 0, 6.3); c.fill(); c.restore();
    drawRings(dt); drawTrail(dt); drawBits(dt, true);

    if (move) {
      since += dt;
      if (MOVES[move.name](since, move, dt)) next();
      click.style.visibility = "hidden";
    } else {
      if (!calm) waited += dt;
      art(c, "point", x, ground);
      if (!calm && Math.random() < dt * 3) {
        var k = Math.random() < 0.5 ? -95 : 110;
        puff(x + k * size, ground - 838 * size, rnd(-6, 6), rnd(18, 34));
      }
      if (waited > SHOW_OFF) start(actOut(), false);
      click.style.visibility = "visible";
      click.style.width = 620 * size + "px"; click.style.height = 850 * size + "px";
      click.style.transform = "translate(" + (x - 330 * size) + "px," + (ground - 850 * size) + "px)";
    }
    drawBits(dt, false);
    if (flash > 0.02 && move) {
      var g = c.createRadialGradient(x, ground, 0, x, ground, 420 * size);
      g.addColorStop(0, "rgba(150,210,255," + 0.45 * flash + ")"); g.addColorStop(1, "rgba(60,130,255,0)");
      c.save(); c.globalCompositeOperation = "lighter"; c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
    }
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden) hush(); });
})();
