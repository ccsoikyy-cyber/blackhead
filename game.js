/* Nose Blackhead Removal Game – 3D ASMR pore-cleaning game (Three.js r128) */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* helpers                                                            */
  /* ------------------------------------------------------------------ */
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smoothstep = function (e0, e1, v) {
    var t = clamp((v - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var $ = function (s) { return document.querySelector(s); };

  var elStart = $('#start'), elDone = $('#done'), elGlError = $('#glError'), btnPlay = $('#btnPlay');

  function fatal(msg) {
    elGlError.textContent = msg;
    elGlError.classList.remove('hidden');
    btnPlay.disabled = true;
  }

  if (!window.THREE) { fatal('Three.js could not be loaded. Check your internet connection and reload the page.'); return; }
  var THREE = window.THREE;

  var canvas = $('#stage');
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    fatal('Your browser or device does not support WebGL, which this game needs.');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1512);
  var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);

  /* ------------------------------------------------------------------ */
  /* skin surface = analytic height field (also used for picking)       */
  /* ------------------------------------------------------------------ */
  var SA = 2.0, SB = 2.3, SH = 0.9; // ellipsoid half-axes (x, y, z)

  function noseHeight(x, y) {
    var t = smoothstep(1.15, -0.8, y);
    var wx = 0.22 + 0.2 * t * t;
    var h = 0.62 * t * Math.exp(-(x * x) / (2 * wx * wx));
    h *= smoothstep(-1.45, -1.0, y);
    h += 0.13 * Math.exp(-((x * x) / 0.07 + ((y + 0.82) * (y + 0.82)) / 0.06)); // tip
    for (var s = -1; s <= 1; s += 2) {
      var dx = x - s * 0.46, dy = y + 0.92;                                       // wings
      h += 0.2 * Math.exp(-(dx * dx / 0.05 + dy * dy / 0.06));
      dx = x - s * 0.25; dy = y + 1.16;                                           // nostrils
      h -= 0.12 * Math.exp(-(dx * dx / 0.012 + dy * dy / 0.008));
      dx = x - s * 0.7; dy = y + 0.7;                                             // cheek grooves
      h -= 0.05 * Math.exp(-(dx * dx / 0.02 + dy * dy / 0.1));
    }
    return h;
  }

  function surfZ(x, y) {
    var rx = x / SA, ry = y / SB, r2 = rx * rx + ry * ry;
    if (r2 >= 1) return 0;
    var r = Math.sqrt(r2);
    var dome = SH * Math.sqrt(1 - r2);
    var fade = 1 - smoothstep(0.55, 0.95, r);
    return dome + noseHeight(x, y) * fade;
  }

  function surfNormal(x, y, out) {
    var e = 0.006;
    var zx = (surfZ(x + e, y) - surfZ(x - e, y)) / (2 * e);
    var zy = (surfZ(x, y + e) - surfZ(x, y - e)) / (2 * e);
    return out.set(-zx, -zy, 1).normalize();
  }

  // ray (local space) vs height field; returns t or -1
  function raySurface(o, d) {
    if (d.z > -1e-6) return -1;
    var t = Math.max(0, (1.85 - o.z) / d.z);
    var tEnd = (-0.1 - o.z) / d.z;
    var prev = t, step = 0.02;
    for (; t < tEnd; t += step) {
      var z = o.z + d.z * t;
      if (z <= surfZ(o.x + d.x * t, o.y + d.y * t)) {
        var lo = prev, hi = t;
        for (var i = 0; i < 14; i++) {
          var mid = (lo + hi) * 0.5;
          if (o.z + d.z * mid <= surfZ(o.x + d.x * mid, o.y + d.y * mid)) hi = mid; else lo = mid;
        }
        return hi;
      }
      prev = t;
    }
    return -1;
  }

  /* ------------------------------------------------------------------ */
  /* scene: lights, face mesh                                           */
  /* ------------------------------------------------------------------ */
  scene.add(new THREE.HemisphereLight(0xffe6d6, 0x3a2a22, 0.75));
  var key = new THREE.DirectionalLight(0xfff0e0, 1.0); key.position.set(2.5, 3, 5); scene.add(key);
  var fill = new THREE.DirectionalLight(0xffb8a0, 0.35); fill.position.set(-3, -1, 3); scene.add(fill);
  var lamp = new THREE.PointLight(0xfff2e6, 0.55, 12); lamp.position.set(0, 1, 4); scene.add(lamp);

  var face = new THREE.Group();
  scene.add(face);

  function makeBumpTexture() {
    var S = 1024, c = document.createElement('canvas');
    c.width = c.height = S;
    var g = c.getContext('2d');
    var img = g.createImageData(S, S), i, v;
    for (i = 0; i < S * S; i++) {
      v = 128 + (Math.random() - 0.5) * 26;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (i = 0; i < 1500; i++) {
      var x = Math.random() * S, y = Math.random() * S, r = rand(3, 6);
      var grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(40,40,40,0.75)');
      grad.addColorStop(1, 'rgba(128,128,128,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function buildSkin() {
    var W = 260, H = 210, XM = 3.2, YM = 2.6;
    var geo = new THREE.PlaneGeometry(1, 1, W, H);
    var pos = geo.attributes.position;
    var uv = geo.attributes.uv;
    var col = new Float32Array(pos.count * 3);
    for (var i = 0; i < pos.count; i++) {
      var u = pos.getX(i) * 2, v = pos.getY(i) * 2;
      // denser mesh in the centre where the nose is
      var x = XM * (0.55 * u + 0.45 * u * u * u);
      var y = YM * (0.55 * v + 0.45 * v * v * v);
      pos.setXYZ(i, x, y, surfZ(x, y));
      uv.setXY(i, x / 1.66, y / 1.66);

      var r = Math.sqrt((x / SA) * (x / SA) + (y / SB) * (y / SB));
      var tip = Math.exp(-((x * x) / 0.12 + ((y + 0.85) * (y + 0.85)) / 0.1));
      var wing = 0;
      var nos = 0;
      for (var s = -1; s <= 1; s += 2) {
        var wx = x - s * 0.46, wy = y + 0.92;
        wing = Math.max(wing, Math.exp(-(wx * wx / 0.08 + wy * wy / 0.09)));
        var nx = x - s * 0.25, ny = y + 1.16;
        nos = Math.max(nos, Math.exp(-(nx * nx / 0.02 + ny * ny / 0.012)));
      }
      var red = clamp(0.55 * tip + 0.5 * wing, 0, 1) * 0.6;
      var cr = lerp(0.86, 0.84, red), cg = lerp(0.64, 0.42, red), cb = lerp(0.53, 0.38, red);
      var k = clamp(nos * 1.3, 0, 1);
      cr = lerp(cr, 0.15, k); cg = lerp(cg, 0.06, k); cb = lerp(cb, 0.05, k);
      var vary = 1 + 0.035 * Math.sin(x * 7.3 + y * 3.1) + 0.03 * Math.sin(x * 13 + y * 9.7);
      var under = 1 - 0.5 * smoothstep(-1.2, -1.5, y);
      var edge = 1 - 0.9 * smoothstep(0.8, 1.02, r);
      var m = vary * under * edge;
      col[i * 3] = cr * m; col[i * 3 + 1] = cg * m; col[i * 3 + 2] = cb * m;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();

    var mat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0,
      bumpMap: makeBumpTexture(),
      bumpScale: 2.5,
      clearcoat: 0.2,
      clearcoatRoughness: 0.45,
      emissive: new THREE.Color(0x3a1510),
      emissiveIntensity: 0.35
    });
    return new THREE.Mesh(geo, mat);
  }
  var skin = buildSkin();
  face.add(skin);

  /* ------------------------------------------------------------------ */
  /* pores                                                              */
  /* ------------------------------------------------------------------ */
  var Z = new THREE.Vector3(0, 0, 1);
  var plugGeo = new THREE.SphereGeometry(1, 14, 10);
  var holeGeo = new THREE.CircleGeometry(1, 24);
  var rimGeo = new THREE.RingGeometry(1, 1.7, 28);
  var plugMats = [0x5b4630, 0x4a3826, 0x6a5236].map(function (c) {
    return new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0 });
  });
  var tipMat = new THREE.MeshStandardMaterial({ color: 0x0a0706, roughness: 0.25 });
  var GEL = new THREE.Color(0xf0c4ae), HOLE_DARK = new THREE.Color(0x1d0e0a), HOLE_OPEN = new THREE.Color(0x2a110c);

  function Pore(p, n, size, hard) {
    this.p = p; this.n = n; this.size = size; this.hard = hard;
    this.state = 'plug'; // plug -> open -> filled -> closed
    this.prog = 0; this.fill = 0; this.close = 0;
    this.touched = false; this.stuck = false;

    this.group = new THREE.Group();
    this.group.position.copy(p);
    this.group.quaternion.setFromUnitVectors(Z, n);

    this.holeMat = new THREE.MeshStandardMaterial({
      color: 0x1d0e0a, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    this.hole = new THREE.Mesh(holeGeo, this.holeMat);
    this.hole.position.z = 0.003;
    this.hole.scale.setScalar(size * 1.3);

    this.rimMat = new THREE.MeshBasicMaterial({
      color: 0xc4564e, transparent: true, opacity: 0, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide
    });
    this.rim = new THREE.Mesh(rimGeo, this.rimMat);
    this.rim.position.z = 0.004;
    this.rim.scale.setScalar(size * 1.0);

    this.plug = new THREE.Group();
    var body = new THREE.Mesh(plugGeo, plugMats[(Math.random() * plugMats.length) | 0]);
    body.scale.set(size * 0.95, size * 0.95, size * 1.1);
    body.position.z = size * 0.15;
    var tip = new THREE.Mesh(plugGeo, tipMat);
    tip.scale.setScalar(size * 0.62);
    tip.position.z = size * 1.05;
    this.plug.add(body, tip);

    this.group.add(this.hole, this.rim, this.plug);
    face.add(this.group);
  }

  Pore.prototype.update = function () {
    var s = this.size;
    if (this.state === 'plug') {
      var pr = clamp(this.prog, 0, 1);
      this.plug.scale.set(1 - 0.25 * pr, 1 - 0.25 * pr, 1 + pr * 2.4);
      if (this.touched || this.stuck) {
        this.plug.rotation.set((Math.random() - 0.5) * 0.18 * pr, (Math.random() - 0.5) * 0.18 * pr, 0);
      } else {
        this.plug.rotation.set(0, 0, 0);
      }
      this.rimMat.opacity = pr * 0.35;
      this.hole.scale.setScalar(s * (1.3 + pr * 0.3));
    } else if (this.state === 'open') {
      this.holeMat.color.copy(HOLE_OPEN);
      this.hole.scale.setScalar(s * 1.7);
      this.rimMat.opacity = 0.55;
      this.rim.scale.setScalar(s * 1.05);
    } else if (this.state === 'filled') {
      var f = clamp(this.fill, 0, 1);
      this.holeMat.color.copy(HOLE_OPEN).lerp(GEL, f);
      this.holeMat.roughness = lerp(0.7, 0.12, f);
      this.hole.scale.setScalar(s * 1.7);
      this.rimMat.opacity = lerp(0.55, 0.25, f);
    } else if (this.state === 'closed') {
      var c = 1 - clamp(this.close, 0, 1);
      this.hole.scale.setScalar(Math.max(0.0001, s * 1.7 * c));
      this.rimMat.opacity = 0.25 * c;
    }
  };

  // phase 2 shows fill progress on 'open' pores too
  Pore.prototype.showFill = function () {
    var f = clamp(this.fill, 0, 1);
    this.holeMat.color.copy(HOLE_OPEN).lerp(GEL, f);
    this.holeMat.roughness = lerp(0.7, 0.12, f);
    this.rimMat.opacity = lerp(0.55, 0.3, f);
  };

  /* ------------------------------------------------------------------ */
  /* game state                                                         */
  /* ------------------------------------------------------------------ */
  var TOOLS = {
    loop:     { phase: 1, label: 'Extractor', radius: 0.10, hint: 'Press the loop on a blackhead and wiggle it back and forth.' },
    fingers:  { phase: 1, label: 'Fingers',   radius: 0.12, hint: 'Press and hold on a blackhead to squeeze it out.' },
    tweezers: { phase: 1, label: 'Tweezers',  radius: 0.07, hint: 'Pinch and hold on a blackhead to pull it out.' },
    suction:  { phase: 1, label: 'Suction',   radius: 0.20, hint: 'Hold the cup over blackheads to draw them out.' },
    strip:    { phase: 1, label: 'Pore strip', radius: 0.36, hint: 'Hold to let the strip stick, then let go to peel it off.' },
    scraper:  { phase: 1, label: 'Scraper',   radius: 0.20, hint: 'Drag the scraper across the skin to lift blackheads.' },
    serum:    { phase: 2, label: 'Serum',     radius: 0.17, hint: 'Rub the serum over the open pores to fill them.' },
    cold:     { phase: 3, label: 'Ice',       radius: 0.17, hint: 'Press the ice on the filled pores to close them.' }
  };

  var ICONS = {
    loop: '<circle cx="8" cy="8" r="4.5"/><path d="M11.5 11.5L20 20"/>',
    fingers: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M7 15c0 4 2 6 5 6s5-2 5-6"/>',
    tweezers: '<path d="M5 4l7 14M19 4l-7 14M12 18v3"/>',
    suction: '<rect x="8" y="3" width="8" height="5" rx="2"/><path d="M6 21l2-13h8l2 13z"/>',
    strip: '<path d="M5 8c3-4 11-4 14 0v8c-3 4-11 4-14 0z"/><path d="M9 11h6M9 14h6"/>',
    scraper: '<path d="M4 20l8-8"/><path d="M12 12l6-6 2.5 2.5-6 6z"/>',
    serum: '<path d="M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z"/>',
    cold: '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/>',
    rotate: '<path d="M20 12a8 8 0 11-3-6.2"/><path d="M20 4v4h-4"/>'
  };

  var game = {
    playing: false, level: 1, phase: 1, tool: 'loop', rotateMode: false,
    pores: [], total: 0, t0: 0, finishing: false
  };

  var rot = { tx: 0, ty: 0 };
  var zoom = { cur: 1, target: 1 };
  var mode = 'none'; // none | tool | rotate | pinch
  var ptr = { ndc: new THREE.Vector2(), down: false, type: 'mouse', has: false };
  var pointers = {};
  var pinchDist = 0;

  var strip = { active: false, timer: 0, anchor: new THREE.Vector3(), n: new THREE.Vector3() };
  var prevHit = new THREE.Vector3(), hasPrev = false;
  var cursorOff = 0.09, smoothIntensity = 0;

  /* ------------------------------------------------------------------ */
  /* UI                                                                 */
  /* ------------------------------------------------------------------ */
  var elHud = $('#hud'), elToolbar = $('#toolbar'), elHint = $('#hint'), elToast = $('#toast');
  var elCounter = $('#counter'), elFill = $('#meterFill'), elMeter = $('#meter'), elLevel = $('#levelLabel');
  var elPhases = [].slice.call(document.querySelectorAll('#phases li'));
  var toastTimer = 0;

  function toast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { elToast.classList.remove('show'); }, 2400);
  }

  function counts() {
    var c = { plug: 0, open: 0, filled: 0, closed: 0 };
    for (var i = 0; i < game.pores.length; i++) c[game.pores[i].state]++;
    return c;
  }

  function updateHUD() {
    var c = counts(), n = game.total, done, label;
    if (game.phase === 1) { done = n - c.plug; label = 'blackheads removed'; }
    else if (game.phase === 2) { done = c.filled + c.closed; label = 'pores filled'; }
    else { done = c.closed; label = 'pores closed'; }
    elCounter.textContent = done + ' / ' + n + ' ' + label;
    var pct = n ? Math.round(done / n * 100) : 0;
    elFill.style.width = pct + '%';
    elMeter.setAttribute('aria-valuenow', pct);
    elLevel.textContent = 'Level ' + game.level;
    elPhases.forEach(function (li) {
      var ph = +li.getAttribute('data-phase');
      li.classList.toggle('active', ph === game.phase);
      li.classList.toggle('done', ph < game.phase);
    });
  }

  function svg(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>';
  }

  function buildToolbar() {
    elToolbar.innerHTML = '';
    Object.keys(TOOLS).forEach(function (id) {
      if (TOOLS[id].phase !== game.phase) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'tool'; b.setAttribute('data-tool', id);
      b.innerHTML = svg(id) + '<span>' + TOOLS[id].label + '</span>';
      b.addEventListener('click', function () { selectTool(id); });
      elToolbar.appendChild(b);
    });
    var r = document.createElement('button');
    r.type = 'button'; r.className = 'tool divider'; r.id = 'btnRotate';
    r.innerHTML = svg('rotate') + '<span>Rotate</span>';
    r.addEventListener('click', toggleRotate);
    elToolbar.appendChild(r);
    refreshToolbar();
  }

  function refreshToolbar() {
    [].forEach.call(elToolbar.querySelectorAll('.tool'), function (b) {
      var id = b.getAttribute('data-tool');
      if (id) b.classList.toggle('active', !game.rotateMode && id === game.tool);
      else b.classList.toggle('active', game.rotateMode);
    });
    elHint.textContent = game.rotateMode ? 'Drag to turn the nose. Scroll or pinch to zoom.' : TOOLS[game.tool].hint;
  }

  function toggleRotate() {
    endTool();
    game.rotateMode = !game.rotateMode;
    refreshToolbar();
  }

  function selectTool(id) {
    if (!TOOLS[id] || TOOLS[id].phase !== game.phase) return;
    endTool();
    game.tool = id;
    game.rotateMode = false;
    setCursorModel(id);
    refreshToolbar();
  }

  /* ------------------------------------------------------------------ */
  /* cursor (tool models)                                               */
  /* ------------------------------------------------------------------ */
  var V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };
  var Y = V3(0, 1, 0);

  var metal = new THREE.MeshStandardMaterial({ color: 0xcfd3d8, metalness: 0.5, roughness: 0.3 });
  var grip = new THREE.MeshStandardMaterial({ color: 0x3b6f5a, roughness: 0.5 });
  var rubber = new THREE.MeshStandardMaterial({ color: 0x2e2a28, roughness: 0.7 });
  var fleshMat = new THREE.MeshStandardMaterial({ color: 0xe9b39c, roughness: 0.6 });

  function rod(r1, r2, len, mat, from, dir) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 14), mat);
    var d = dir.clone().normalize();
    m.quaternion.setFromUnitVectors(Y, d);
    m.position.copy(from).addScaledVector(d, len / 2);
    return m;
  }

  var models = {};

  (function buildModels() {
    var g, dir;

    // extractor loop
    g = new THREE.Group();
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 10, 32), metal);
    ring.position.z = 0.012; g.add(ring);
    dir = V3(0.15, 0.62, 0.77);
    g.add(rod(0.016, 0.016, 0.5, metal, V3(0, 0.075, 0.012), dir));
    g.add(rod(0.034, 0.028, 0.55, grip, V3(0, 0.075, 0.012).addScaledVector(dir.clone().normalize(), 0.5), dir));
    models.loop = g;

    // fingers
    g = new THREE.Group();
    var fL = new THREE.Group(), fR = new THREE.Group();
    [fL, fR].forEach(function (f, i) {
      var sgn = i === 0 ? -1 : 1;
      f.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), fleshMat));
      f.add(rod(0.1, 0.1, 0.8, fleshMat, V3(0, 0, 0), V3(sgn * 0.25, 0.55, 0.8)));
      g.add(f);
    });
    g.userData.setPress = function (v) {
      var gap = lerp(0.17, 0.07, v);
      fL.position.set(-gap, 0, 0.09); fR.position.set(gap, 0, 0.09);
    };
    g.userData.setPress(0);
    models.fingers = g;

    // tweezers
    g = new THREE.Group();
    var tw = new THREE.Group(); tw.rotation.x = -0.9; g.add(tw);
    var arms = [];
    [-1, 1].forEach(function (sgn) {
      var a = new THREE.Group();
      var b = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.026, 0.9), metal);
      b.position.z = 0.45; a.add(b); a.userData.sgn = sgn;
      tw.add(a); arms.push(a);
    });
    g.userData.setOpen = function (v) { arms.forEach(function (a) { a.rotation.y = a.userData.sgn * v; }); };
    g.userData.setOpen(0.16);
    models.tweezers = g;

    // suction cup
    g = new THREE.Group();
    var glass = new THREE.MeshStandardMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
    var cup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.22, 28, 1, true), glass);
    cup.rotation.x = Math.PI / 2; cup.position.z = 0.11; g.add(cup);
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), rubber);
    bulb.position.z = 0.3; g.add(bulb);
    g.add(rod(0.035, 0.035, 0.7, rubber, V3(0, 0, 0.3), V3(0.2, 0.6, 0.8)));
    models.suction = g;

    // pore strip
    g = new THREE.Group();
    var smat = new THREE.MeshStandardMaterial({ color: 0xbfe6d0, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, roughness: 0.4 });
    var patch = new THREE.Mesh(new THREE.CircleGeometry(1, 36), smat);
    patch.scale.set(TOOLS.strip.radius, TOOLS.strip.radius * 0.8, 1);
    patch.position.z = 0.03;
    g.add(patch);
    g.userData.mat = smat;
    models.strip = g;

    // scraper
    g = new THREE.Group();
    var bladeWrap = new THREE.Group(); bladeWrap.scale.set(1, 0.6, 1);
    var blade = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 32), metal);
    blade.rotation.x = Math.PI / 2; bladeWrap.add(blade); bladeWrap.position.z = 0.015;
    g.add(bladeWrap);
    g.add(rod(0.02, 0.02, 0.4, metal, V3(0, 0.1, 0.02), V3(0, 0.6, 0.8)));
    g.add(rod(0.035, 0.03, 0.5, grip, V3(0, 0.1, 0.02).addScaledVector(V3(0, 0.6, 0.8), 0.4), V3(0, 0.6, 0.8)));
    models.scraper = g;

    // serum dropper
    g = new THREE.Group();
    var gold = new THREE.MeshStandardMaterial({ color: 0xf2c76b, transparent: true, opacity: 0.4, roughness: 0.1, depthWrite: false });
    var dome = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), gold);
    dome.scale.z = 0.3; dome.position.z = 0.01; g.add(dome);
    var glassTube = new THREE.MeshStandardMaterial({ color: 0xe8f1ee, transparent: true, opacity: 0.55, roughness: 0.1 });
    g.add(rod(0.025, 0.02, 0.45, glassTube, V3(0, 0, 0.12), V3(0.2, 0.5, 0.84)));
    var bb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), rubber);
    bb.position.copy(V3(0, 0, 0.12).addScaledVector(V3(0.2, 0.5, 0.84).normalize(), 0.5));
    g.add(bb);
    models.serum = g;

    // ice cube
    g = new THREE.Group();
    var ice = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.6, roughness: 0.1, metalness: 0.1 }));
    ice.rotation.set(0.5, 0.4, 0.2); ice.position.z = 0.15;
    g.add(ice);
    models.cold = g;
  })();

  var cursor = new THREE.Group();
  var cursorInner = new THREE.Group();
  cursor.add(cursorInner);
  cursor.visible = false;
  face.add(cursor);

  function setCursorModel(id) {
    while (cursorInner.children.length) cursorInner.remove(cursorInner.children[0]);
    cursorInner.add(models[id]);
  }

  /* ------------------------------------------------------------------ */
  /* particles + peel ghosts                                            */
  /* ------------------------------------------------------------------ */
  var particles = [], ghosts = [];
  var specMat = new THREE.MeshStandardMaterial({ color: 0x120b08, roughness: 0.4 });
  var bigMat = plugMats[0];

  function spawnParticles(pore) {
    var wp = face.localToWorld(pore.p.clone());
    var wn = pore.n.clone().applyQuaternion(face.quaternion);
    var i, m, v;
    m = new THREE.Mesh(plugGeo, bigMat);
    m.scale.set(pore.size * 0.9, pore.size * 0.9, pore.size * 2.2);
    m.quaternion.copy(face.quaternion).multiply(pore.group.quaternion);
    m.position.copy(wp);
    scene.add(m);
    particles.push({ m: m, v: wn.clone().multiplyScalar(1.2).add(V3(rand(-.2, .2), rand(0, .4), rand(-.2, .2))), life: 0.9, max: 0.9 });
    for (i = 0; i < 6; i++) {
      m = new THREE.Mesh(plugGeo, specMat);
      m.scale.setScalar(pore.size * rand(0.12, 0.25));
      m.position.copy(wp);
      scene.add(m);
      v = wn.clone().multiplyScalar(rand(0.6, 1.4)).add(V3(rand(-.6, .6), rand(-.1, .8), rand(-.6, .6)));
      particles.push({ m: m, v: v, life: rand(0.5, 0.9), max: 0.9 });
    }
  }

  function updateParticles(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      p.v.y -= 4 * dt;
      p.m.position.addScaledVector(p.v, dt);
      if (p.life < 0.25) {
        var s = Math.max(0.001, p.life / 0.25);
        p.m.scale.multiplyScalar(Math.pow(s, dt * 6));
      }
      if (p.life <= 0) { scene.remove(p.m); particles.splice(i, 1); }
    }
    for (var j = ghosts.length - 1; j >= 0; j--) {
      var g = ghosts[j];
      g.t += dt;
      g.m.position.copy(g.p).addScaledVector(g.n, 0.03 + g.t * 1.6);
      g.m.material.opacity = Math.max(0, 0.55 * (1 - g.t / 0.4));
      if (g.t >= 0.4) { face.remove(g.m); g.m.material.dispose(); ghosts.splice(j, 1); }
    }
  }

  function spawnPeel() {
    var src = models.strip.children[0];
    var m = new THREE.Mesh(src.geometry, src.material.clone());
    m.scale.copy(src.scale);
    m.quaternion.setFromUnitVectors(Z, strip.n);
    m.position.copy(strip.anchor);
    face.add(m);
    ghosts.push({ m: m, t: 0, p: strip.anchor.clone(), n: strip.n.clone() });
  }

  /* ------------------------------------------------------------------ */
  /* levels                                                             */
  /* ------------------------------------------------------------------ */
  function clearPores() {
    game.pores.forEach(function (p) {
      face.remove(p.group);
      p.holeMat.dispose(); p.rimMat.dispose();
    });
    game.pores = [];
  }

  function generatePores(n, lv) {
    var pts = [], tries = 0;
    while (pts.length < n && tries < 9000) {
      tries++;
      var x = rand(-0.95, 0.95), y = rand(-1.12, 1.02);
      if (Math.sqrt((x / SA) * (x / SA) + (y / SB) * (y / SB)) > 0.8) continue;
      var w = noseHeight(x, y) / 0.75;
      if (Math.random() > Math.max(0.12, Math.min(1, w * 1.1))) continue;
      if (y < -1.02 && Math.abs(x) < 0.42) continue;
      var ok = true;
      for (var i = 0; i < pts.length; i++) {
        var dx = pts[i].x - x, dy = pts[i].y - y;
        if (dx * dx + dy * dy < 0.015) { ok = false; break; }
      }
      if (ok) pts.push({ x: x, y: y });
    }
    pts.forEach(function (q) {
      var p = new THREE.Vector3(q.x, q.y, surfZ(q.x, q.y));
      var nrm = surfNormal(q.x, q.y, new THREE.Vector3());
      game.pores.push(new Pore(p, nrm, rand(0.03, 0.048), rand(0.85, 1.25) * (1 + 0.05 * (lv - 1))));
    });
    game.total = game.pores.length;
  }

  function startLevel(lv) {
    endTool();
    game.level = lv;
    game.finishing = false;
    clearPores();
    generatePores(Math.min(40 + 6 * (lv - 1), 90), lv);
    game.phase = 1;
    game.tool = 'loop';
    game.rotateMode = false;
    game.t0 = performance.now();
    setCursorModel('loop');
    buildToolbar();
    updateHUD();
    elDone.classList.add('hidden');
  }

  function checkPhase() {
    var c = counts();
    if (game.phase === 1 && c.plug === 0) {
      game.phase = 2; game.tool = 'serum';
      Sound.whoosh(); toast('All blackheads out. Now fill the open pores.');
      endTool(); setCursorModel('serum'); buildToolbar();
    } else if (game.phase === 2 && c.open === 0) {
      game.phase = 3; game.tool = 'cold';
      Sound.whoosh(); toast('Pores filled. Close them with ice.');
      endTool(); setCursorModel('cold'); buildToolbar();
    } else if (game.phase === 3 && c.closed === game.total && !game.finishing) {
      game.finishing = true;
      endTool();
      setTimeout(finishLevel, 700);
    }
    updateHUD();
  }

  function finishLevel() {
    var secs = Math.round((performance.now() - game.t0) / 1000);
    var m = Math.floor(secs / 60), s = secs % 60;
    $('#doneStats').textContent = 'Level ' + game.level + ' finished: ' + game.total + ' pores cleaned in ' + m + ':' + (s < 10 ? '0' : '') + s + '.';
    Sound.chime();
    elDone.classList.remove('hidden');
  }

  function extract(p) {
    p.state = 'open'; p.prog = 1; p.stuck = false;
    p.plug.visible = false;
    p.update();
    spawnParticles(p);
    Sound.pop();
    checkPhase();
  }

  /* ------------------------------------------------------------------ */
  /* tools                                                              */
  /* ------------------------------------------------------------------ */
  function nearest(local, R, state) {
    var best = null, bd = R;
    for (var i = 0; i < game.pores.length; i++) {
      var p = game.pores[i];
      if (p.state !== state) continue;
      var d = p.p.distanceTo(local);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  function toolDown(hit) {
    mode = 'tool';
    hasPrev = false;
    if (game.tool === 'strip') {
      strip.active = true; strip.timer = 0;
      strip.anchor.copy(hit.p); strip.n.copy(hit.n);
    }
    if (game.tool === 'fingers' || game.tool === 'suction') Sound.squish();
  }

  function endTool() {
    if (mode === 'tool' && strip.active) releaseStrip();
    if (mode === 'tool') mode = 'none';
    strip.active = false;
    hasPrev = false;
    game.pores.forEach(function (p) { p.touched = false; });
  }

  function releaseStrip() {
    var i, p;
    strip.active = false;
    if (strip.timer > 1.1) {
      var got = false;
      for (i = 0; i < game.pores.length; i++) {
        p = game.pores[i];
        if (p.state === 'plug' && p.stuck) {
          p.stuck = false;
          if (Math.random() < 0.88) { extract(p); got = true; } else p.prog = 0.5;
        }
      }
      Sound.rip();
      spawnPeel();
      if (!got) toast('Nothing under the strip.');
    } else {
      for (i = 0; i < game.pores.length; i++) { game.pores[i].stuck = false; }
      if (strip.timer > 0.15) toast('Hold a little longer so it sticks.');
    }
  }

  // returns 0..1 sound intensity
  function applyTool(dt, hit) {
    var T = TOOLS[game.tool], R = T.radius, local = hit.p;
    var move = hasPrev ? local.distanceTo(prevHit) : 0;
    prevHit.copy(local); hasPrev = true;
    var speed = move / Math.max(dt, 1e-3);
    var i, p, d, intensity = 0;

    for (i = 0; i < game.pores.length; i++) game.pores[i].touched = false;

    switch (game.tool) {
      case 'loop':
        intensity = clamp(speed * 0.7, 0, 1);
        for (i = 0; i < game.pores.length; i++) {
          p = game.pores[i];
          if (p.state !== 'plug') continue;
          if (p.p.distanceTo(local) < R * 0.9 + p.size) { p.prog += (move * 6.5 + dt * 0.04) / p.hard; p.touched = true; }
        }
        break;
      case 'fingers':
        intensity = 0.55;
        p = nearest(local, R, 'plug');
        if (p) { p.prog += dt * 0.75 / p.hard; p.touched = true; intensity = 0.9; }
        break;
      case 'tweezers':
        intensity = 0.1;
        p = nearest(local, R, 'plug');
        if (p) { p.prog += dt * 0.9 / p.hard; p.touched = true; intensity = 0.5; }
        break;
      case 'suction':
        intensity = 0.6;
        for (i = 0; i < game.pores.length; i++) {
          p = game.pores[i];
          if (p.state !== 'plug') continue;
          d = p.p.distanceTo(local);
          if (d < R) { p.prog += dt * 0.55 * (1 - 0.5 * d / R) / p.hard; p.touched = true; intensity = 1; }
        }
        break;
      case 'scraper':
        intensity = clamp(speed * 0.6, 0, 1);
        for (i = 0; i < game.pores.length; i++) {
          p = game.pores[i];
          if (p.state !== 'plug') continue;
          if (p.p.distanceTo(local) < R) { p.prog += move * 3.2 / p.hard; p.touched = true; }
        }
        break;
      case 'serum':
        intensity = clamp(speed * 0.5, 0, 1) * 0.8;
        for (i = 0; i < game.pores.length; i++) {
          p = game.pores[i];
          if (p.state !== 'open') continue;
          if (p.p.distanceTo(local) < R) {
            p.fill += dt * 0.7 + move * 5; p.touched = true;
            if (p.fill >= 1) { p.state = 'filled'; p.fill = 1; Sound.gloop(); p.update(); checkPhase(); }
            else p.showFill();
          }
        }
        break;
      case 'cold':
        intensity = 0.5;
        for (i = 0; i < game.pores.length; i++) {
          p = game.pores[i];
          if (p.state !== 'filled') continue;
          if (p.p.distanceTo(local) < R) {
            p.close += dt * 1.0; p.touched = true; intensity = 0.8;
            if (p.close >= 1) { p.state = 'closed'; p.close = 1; Sound.click(); p.update(); checkPhase(); }
          }
        }
        break;
    }

    // pores that reached full progress
    for (i = 0; i < game.pores.length; i++) {
      p = game.pores[i];
      if (p.state === 'plug' && p.prog >= 1) extract(p);
    }
    return intensity;
  }

  function updateStrip(dt) {
    strip.timer += dt;
    var R = TOOLS.strip.radius;
    for (var i = 0; i < game.pores.length; i++) {
      var p = game.pores[i];
      if (p.state !== 'plug') continue;
      if (p.p.distanceTo(strip.anchor) < R * 0.9) {
        p.stuck = true;
        p.prog = Math.max(p.prog, Math.min(0.6, strip.timer / 1.1 * 0.6));
      }
    }
    models.strip.userData.mat.opacity = lerp(0.35, 0.85, clamp(strip.timer / 1.1, 0, 1));
    return clamp(strip.timer / 1.1, 0, 1) * 0.8;
  }

  /* ------------------------------------------------------------------ */
  /* picking                                                            */
  /* ------------------------------------------------------------------ */
  var _ray = new THREE.Raycaster(), _inv = new THREE.Matrix4(), _o = new THREE.Vector3(), _d = new THREE.Vector3();

  function pick() {
    _ray.setFromCamera(ptr.ndc, camera);
    face.updateMatrixWorld();
    _inv.copy(face.matrixWorld).invert();
    _o.copy(_ray.ray.origin).applyMatrix4(_inv);
    _d.copy(_ray.ray.direction).transformDirection(_inv);
    var t = raySurface(_o, _d);
    if (t < 0) return null;
    var p = _o.clone().addScaledVector(_d, t);
    if (Math.sqrt((p.x / SA) * (p.x / SA) + (p.y / SB) * (p.y / SB)) > 0.9) return null;
    return { p: p, n: surfNormal(p.x, p.y, new THREE.Vector3()) };
  }

  /* ------------------------------------------------------------------ */
  /* input                                                              */
  /* ------------------------------------------------------------------ */
  function setPtr(e) {
    ptr.ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ptr.type = e.pointerType || 'mouse';
    ptr.has = true;
  }

  function pointerCount() { return Object.keys(pointers).length; }

  canvas.addEventListener('pointerdown', function (e) {
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    Sound.init(); Sound.resume();
    if (!game.playing) return;
    if (pointerCount() === 2) {
      endTool();
      mode = 'pinch';
      var ids = Object.keys(pointers);
      pinchDist = Math.hypot(pointers[ids[0]].x - pointers[ids[1]].x, pointers[ids[0]].y - pointers[ids[1]].y);
      return;
    }
    setPtr(e);
    ptr.down = true;
    var h = game.rotateMode ? null : pick();
    if (!h) mode = 'rotate'; else toolDown(h);
  });

  canvas.addEventListener('pointermove', function (e) {
    var prev = pointers[e.pointerId];
    setPtr(e);
    if (!prev) return;
    var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (mode === 'rotate') {
      rot.ty = clamp(rot.ty + dx * 0.006, -0.7, 0.7);
      rot.tx = clamp(rot.tx + dy * 0.006, -0.5, 0.5);
    } else if (mode === 'pinch' && pointerCount() === 2) {
      var ids = Object.keys(pointers);
      var dist = Math.hypot(pointers[ids[0]].x - pointers[ids[1]].x, pointers[ids[0]].y - pointers[ids[1]].y);
      if (pinchDist > 0) zoom.target = clamp(zoom.target * (pinchDist / dist), 0.55, 1.1);
      pinchDist = dist;
    }
  });

  function pointerEnd(e) {
    delete pointers[e.pointerId];
    if (mode === 'pinch') { if (pointerCount() < 2) mode = 'none'; }
    else {
      if (mode === 'tool') endTool();
      mode = 'none';
    }
    if (pointerCount() === 0) ptr.down = false;
    if (e.pointerType && e.pointerType !== 'mouse') ptr.has = false;
  }
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', pointerEnd);
  canvas.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !ptr.down) ptr.has = false; });

  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    zoom.target = clamp(zoom.target * (1 + e.deltaY * 0.001), 0.55, 1.1);
  }, { passive: false });

  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  window.addEventListener('keydown', function (e) {
    if (!game.playing || !elDone.classList.contains('hidden')) return;
    var ids = Object.keys(TOOLS).filter(function (k) { return TOOLS[k].phase === game.phase; });
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= ids.length) selectTool(ids[n - 1]);
    else if (e.key === 'r' || e.key === 'R') toggleRotate();
    else if (e.key === 'm' || e.key === 'M') toggleSound();
  });

  function toggleSound() {
    var on = !Sound.enabled;
    Sound.setEnabled(on);
    var b = $('#btnSound');
    b.textContent = on ? 'Sound on' : 'Sound off';
    b.setAttribute('aria-pressed', String(on));
  }

  $('#btnSound').addEventListener('click', toggleSound);
  $('#btnNew').addEventListener('click', function () { startLevel(game.level); });
  $('#btnNext').addEventListener('click', function () { startLevel(game.level + 1); });
  $('#btnReplay').addEventListener('click', function () { startLevel(game.level); });

  btnPlay.addEventListener('click', function () {
    Sound.init(); Sound.resume();
    game.playing = true;
    elStart.classList.add('hidden');
    elHud.classList.remove('hidden');
    elToolbar.classList.remove('hidden');
    elHint.classList.remove('hidden');
    startLevel(1);
  });

  /* ------------------------------------------------------------------ */
  /* main loop                                                          */
  /* ------------------------------------------------------------------ */
  function fitCamera() {
    var a = camera.aspect;
    var base = Math.max(5.9, 1.65 + 3.0 / a);
    camera.position.set(0, -0.05, base * zoom.cur);
    camera.lookAt(0, -0.05, 0);
  }

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitCamera();
  }
  window.addEventListener('resize', resize);
  resize();

  setCursorModel('loop');
  var last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    var time = now / 1000;

    // face rotation
    if (!game.playing) {
      face.rotation.y = Math.sin(time * 0.4) * 0.12;
      face.rotation.x = Math.sin(time * 0.3) * 0.05;
    } else {
      var k = Math.min(1, dt * 9);
      face.rotation.y += (rot.ty - face.rotation.y) * k;
      face.rotation.x += (rot.tx - face.rotation.x) * k;
    }
    zoom.cur += (zoom.target - zoom.cur) * Math.min(1, dt * 8);
    fitCamera();
    lamp.position.set(ptr.ndc.x * 2.5, ptr.ndc.y * 2.5 + 0.5, 4);

    var overlayOpen = !elDone.classList.contains('hidden');
    var hit = null;
    if (game.playing && !overlayOpen && ptr.has && !game.rotateMode && mode !== 'rotate' && mode !== 'pinch') hit = pick();

    var intensity = 0;

    // strip is pinned where it was pressed
    if (mode === 'tool' && game.tool === 'strip' && strip.active) {
      intensity = updateStrip(dt);
    } else if (mode === 'tool' && hit && !overlayOpen) {
      intensity = applyTool(dt, hit);
    } else if (mode === 'tool' && !hit) {
      hasPrev = false;
      game.pores.forEach(function (p) { p.touched = false; });
    } else {
      for (var q = 0; q < game.pores.length; q++) game.pores[q].touched = false;
    }

    // cursor
    var pressed = mode === 'tool';
    if (game.tool === 'strip' && strip.active) {
      cursor.visible = true;
      cursor.position.copy(strip.anchor);
      cursor.quaternion.setFromUnitVectors(Z, strip.n);
    } else if (hit) {
      cursor.visible = true;
      var target = pressed ? 0.006 : 0.09;
      cursorOff += (target - cursorOff) * Math.min(1, dt * 18);
      cursor.position.copy(hit.p).addScaledVector(hit.n, cursorOff);
      cursor.quaternion.setFromUnitVectors(Z, hit.n);
    } else {
      cursor.visible = false;
    }
    canvas.style.cursor = game.rotateMode || mode === 'rotate' ? (mode === 'rotate' ? 'grabbing' : 'grab') : (hit ? 'none' : 'default');

    // tool animations
    if (game.tool === 'fingers' && models.fingers.userData.setPress) {
      models.fingers.userData.setPress(pressed ? 1 : 0);
    }
    if (game.tool === 'tweezers' && models.tweezers.userData.setOpen) {
      models.tweezers.userData.setOpen(pressed ? 0.02 : 0.16);
    }
    if (game.tool === 'strip' && !strip.active) models.strip.userData.mat.opacity = 0.35;

    // pores
    for (var i = 0; i < game.pores.length; i++) {
      var p = game.pores[i];
      if (p.state === 'plug' && !p.touched && !p.stuck && p.prog > 0) p.prog = Math.max(0, p.prog - dt * 0.35);
      if (p.state === 'filled' && !p.touched && p.close > 0 && p.close < 1) p.close = Math.max(0, p.close - dt * 0.4);
      if (p.state === 'filled' && p.close > 0) { p.hole.scale.setScalar(Math.max(0.0001, p.size * 1.7 * (1 - clamp(p.close, 0, 1)))); }
      else if (p.state === 'plug' || p.state === 'filled' || p.state === 'closed') p.update();
      if (p.state === 'filled' && p.close > 0) p.rimMat.opacity = 0.25 * (1 - clamp(p.close, 0, 1));
    }

    // sound
    smoothIntensity += (intensity - smoothIntensity) * Math.min(1, dt * 14);
    Sound.texture(mode === 'tool' ? game.tool : '', mode === 'tool' ? smoothIntensity : 0);

    updateParticles(dt);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
})();
