/* LaughTale – day / night sky + theme toggle (v2: higher-quality sky)
 *
 *   day   → pale sky, glowing sun with soft rays, volumetric clouds, seagulls and swifts
 *   night → deep sky, stars, moon, dark moonlit clouds
 * Shares window.ltPhase (0 = day … 1 = night) with the sea script in index.html.
 */
(() => {
  "use strict";

  const canvas = document.getElementById("sky");
  const button = document.getElementById("themeButton");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const root = document.documentElement;
  const REDUCED = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const TAU = Math.PI * 2;

  const rnd   = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp  = (a, b, p) => a + (b - a) * p;
  const mix   = (a, b, p) => a.map((v, i) => lerp(v, b[i], p));
  const rgba  = (c, a) =>
    "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (a === undefined ? 1 : +a.toFixed(3)) + ")";
  function makeRng(seed) {                       // small seeded RNG so every cloud looks the same on each visit
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }

  /* ---------- theme state ---------- */
  let night = root.getAttribute("data-theme") === "dark";
  let phase = night ? 1 : 0;
  window.ltPhase = phase;

  /* ---------- sizing ---------- */
  let W = 0, H = 0, DPR = 1, horizon = 0;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width  = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const seaH = Math.round(Math.min(300, Math.max(190, H * 0.34)));   // same formula as the sea canvases
    horizon = H - seaH * 0.64 + 10;
  }

  const celX = () => clamp(W * 0.78, 80, W - 80);
  const celY = () => clamp(H * 0.2, 120, 220);
  const uiScale = () => clamp(W / 1280, 0.55, 1);

  /* =====================================================================
     STARS
     ===================================================================== */
  const stars = Array.from({ length: 95 }, () => ({
    u: Math.random(), v: Math.random() * 0.92,
    r: rnd(0.5, 1.6), tw: rnd(0.6, 2.2), ph: rnd(0, TAU),
  }));

  /* =====================================================================
     CLOUDS – pre-rendered volumetric sprites
     Each cloud is built from ~90 overlapping soft puffs. Every puff is a radial
     gradient lit from the upper-left, then the whole cloud gets a shaded, flat
     underside and a soft top light. A day and a night version are cross-faded.
     ===================================================================== */
  const DAY_CLOUD   = { hi: [255, 255, 255], mid: [246, 250, 254], sh: [128, 152, 186] };
  const NIGHT_CLOUD = { hi: [104, 120, 168], mid: [44, 56, 94],    sh: [12, 18, 38]   };

  function buildCloud(w, h, seed, pal, isNight) {
    const rng = makeRng(seed);
    const cv = document.createElement("canvas");
    const RES = DPR * 0.8;                                             // built at lower resolution: scaling up gives natural softness
    cv.width = Math.ceil(w * RES); cv.height = Math.ceil(h * RES);
    const g = cv.getContext("2d");
    g.scale(RES, RES);

    const baseY = h * 0.76, maxH = h * 0.66;
    const puffs = [];
    for (let i = 0; i < 130; i++) {
      const u = 0.06 + 0.88 * rng();
      const dome = Math.pow(Math.sin(Math.PI * u), 0.8);              // taller in the middle
      const k = rng();                                                // 0 = near the base, 1 = on the top surface
      const y = baseY - 4 - Math.pow(k, 0.8) * dome * maxH;
      let r = w * (0.03 + 0.09 * rng() * rng() * 1.6) * (0.55 + 0.6 * dome) * (1.15 - 0.5 * k);   // smaller puffs on the edge = cauliflower look
      r = Math.min(r, y - 1);
      puffs.push({ x: clamp(u * w, r + 2, w - r - 2), y, r });
    }
    puffs.sort((a, b) => b.y - a.y);                                  // low puffs first, top puffs last

    for (const p of puffs) {
      const tt = clamp((p.y - (baseY - maxH)) / maxH, 0, 1);             // 0 = crown, 1 = base
      const shade = Math.pow(tt, 1.5) * 0.62;                              // lower puffs sit in shadow
      const body = mix(pal.mid, pal.sh, shade);
      const lit  = mix(pal.hi, body, isNight ? 0.72 + shade * 0.25 : 0.2 + shade);   // moonlit clouds: much flatter, no bright blobs
      const gr = g.createRadialGradient(p.x - 0.18 * p.r, p.y - 0.25 * p.r, p.r * 0.05, p.x, p.y, p.r);
      gr.addColorStop(0,   rgba(lit, 1));
      gr.addColorStop(0.5, rgba(body, 0.92));
      gr.addColorStop(1,   rgba(body, 0));
      g.fillStyle = gr;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill();
    }

    g.globalCompositeOperation = "source-atop";                       // shade the belly, light the crown
    const sg = g.createLinearGradient(0, baseY - maxH * 0.55, 0, baseY + 6);
    sg.addColorStop(0, rgba(pal.sh, 0));
    sg.addColorStop(1, rgba(pal.sh, isNight ? 0.55 : 0.5));
    g.fillStyle = sg; g.fillRect(0, 0, w, h);
    const tg = g.createLinearGradient(0, baseY - maxH, 0, baseY - maxH * 0.45);
    tg.addColorStop(0, rgba(pal.hi, isNight ? 0.24 : 0.55));
    tg.addColorStop(1, rgba(pal.hi, 0));
    g.fillStyle = tg; g.fillRect(0, 0, w, h);

    g.globalCompositeOperation = "destination-out";                   // soft flat bottom
    const fg = g.createLinearGradient(0, baseY - 2, 0, baseY + 16);
    fg.addColorStop(0, "rgba(0,0,0,0)"); fg.addColorStop(1, "rgba(0,0,0,1)");
    g.fillStyle = fg; g.fillRect(0, baseY - 2, w, h - baseY + 2);
    return cv;
  }

  function buildCirrus(w, h, seed, isNight) {                         // thin wispy high cloud
    const rng = makeRng(seed);
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(w * DPR * 0.6); cv.height = Math.ceil(h * DPR * 0.6);
    const g = cv.getContext("2d");
    g.scale(DPR * 0.6, DPR * 0.6);
    const col = isNight ? [128, 148, 200] : [255, 255, 255];
    for (let i = 0; i < 20; i++) {
      g.save();
      g.translate(w * (0.12 + 0.76 * rng()), h * (0.2 + 0.6 * rng()));
      g.rotate(-0.07 + rng() * 0.14);
      g.scale(w * (0.1 + 0.22 * rng()), h * (0.035 + 0.06 * rng()));
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, rgba(col, isNight ? 0.2 : 0.5));
      gr.addColorStop(1, rgba(col, 0));
      g.fillStyle = gr;
      g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill();
      g.restore();
    }
    return cv;
  }

  const CLOUD_DEFS = [
    { w: 520, h: 250, seed: 3,  d: 1.15, y: 0.18, speed: 9,  u: 0.55, moon: true },   // always drifts across the sun / moon
    { w: 480, h: 230, seed: 7,  d: 1.0,  y: 0.03, speed: 11, u: 0.08 },
    { w: 560, h: 260, seed: 19, d: 1.3,  y: 0.12, speed: 13, u: 0.30 },
    { w: 430, h: 200, seed: 23, d: 0.8,  y: 0.34, speed: 7,  u: 0.32 },
    { w: 380, h: 180, seed: 31, d: 0.62, y: 0.50, speed: 5,  u: 0.93 },
    { w: 340, h: 160, seed: 41, d: 0.5,  y: 0.62, speed: 4,  u: 0.18 },
    { w: 300, h: 140, seed: 53, d: 0.42, y: 0.72, speed: 3,  u: 0.68 },
  ];
  let clouds = [], cirrus = [];

  function buildSprites() {
    clouds = CLOUD_DEFS.map(def => ({
      ...def,
      day:   buildCloud(def.w, def.h, def.seed, DAY_CLOUD, false),
      night: buildCloud(def.w, def.h, def.seed, NIGHT_CLOUD, true),
    }));
    cirrus = [
      { w: 760, h: 130, y: 0.05, speed: 2.2, u: 0.3,  seed: 5 },
      { w: 620, h: 110, y: 0.27, speed: 1.6, u: 0.85, seed: 9 },
    ].map(def => ({ ...def, day: buildCirrus(def.w, def.h, def.seed, false), night: buildCirrus(def.w, def.h, def.seed, true) }));
  }

  function drawSprite(sp, x, y, sw, sh, p, alpha) {
    const a = 1 - p, b = p;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    if (a > 0.01) { ctx.globalAlpha = a * alpha; ctx.drawImage(sp.day, x, y, sw, sh); }
    if (b > 0.01) { ctx.globalAlpha = b * alpha; ctx.drawImage(sp.night, x, y, sw, sh); }
    ctx.globalAlpha = 1;
  }

  function drawClouds(t, p) {
    const k = uiScale();
    for (const c of cirrus) {                                         // high wisps, barely moving
      const sw = c.w * k * 1.2, sh = c.h * k * 1.2, span = W + 2 * sw;
      const x = ((c.u * span + t * c.speed) % span) - sw;
      drawSprite(c, x, c.y * horizon, sw, sh, p, 0.9);
    }
    for (const c of clouds) {
      const sc = c.d * k;
      const breathe = 1 + 0.012 * Math.sin(t * 0.05 + c.seed);        // slow billowing
      const sw = c.w * sc * breathe, sh = c.h * sc;
      const span = W + 2 * sw;
      const x = ((c.u * span + t * c.speed * (0.6 + 0.4 * k)) % span) - sw;
      let y = c.y * horizon + Math.sin(t * 0.09 + c.seed) * 3 * c.d;
      if (c.moon) y = lerp(celY() + 70 - 0.1 * sh, celY() + 6 - 0.1 * sh, p);   // at night its crown just covers the lower half of the moon
      y = Math.min(y, horizon - sh * 0.8);
      drawSprite(c, x, y, sw, sh, p, 0.55 + 0.45 * Math.min(1, c.d));  // far clouds are hazier
    }
  }

  /* =====================================================================
     SUN – bloom, soft god-rays, halo, lens-flare ghosts
     ===================================================================== */
  let raySprite = null;
  function buildRays() {
    const S = 520, rng = makeRng(77);
    const cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const g = cv.getContext("2d");
    g.translate(S / 2, S / 2);
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 46; i++) {
      const a = rng() * TAU, wd = 0.012 + rng() * 0.05, len = 150 + rng() * 105;
      for (const [f, al] of [[1, 0.10], [0.6, 0.12], [0.3, 0.14]]) {   // nested wedges → soft edges
        const gr = g.createRadialGradient(0, 0, 18, 0, 0, len);
        gr.addColorStop(0, "rgba(255,240,180," + al + ")");
        gr.addColorStop(1, "rgba(255,240,180,0)");
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, len, a - wd * f, a + wd * f); g.closePath(); g.fill();
      }
    }
    raySprite = cv;
  }

  function drawSun(t, p) {
    if (p > 0.995) return;
    const x = celX(), base = celY();
    const y = base + p * (horizon - base + 200);
    const warm = Math.pow(clamp((y - base) / Math.max(1, horizon - base), 0, 1), 1.2);   // turns orange near the horizon
    const core = mix([255, 244, 205], [255, 150, 70], warm);
    const bloomC = mix([255, 238, 190], [255, 160, 80], warm);
    const k = uiScale();

    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = "lighter";

    const R = 430 * (0.6 + 0.4 * k);
    const bloom = ctx.createRadialGradient(0, 0, 0, 0, 0, R);          // wide atmospheric glow
    bloom.addColorStop(0,    rgba(bloomC, 0.60));
    bloom.addColorStop(0.12, rgba(bloomC, 0.30));
    bloom.addColorStop(0.35, rgba(bloomC, 0.10));
    bloom.addColorStop(1,    rgba(bloomC, 0));
    ctx.fillStyle = bloom;
    ctx.fillRect(-R, -R, R * 2, R * 2);

    if (raySprite) {                                                    // two counter-rotating ray layers = shimmer
      const pulse = 0.85 + 0.15 * Math.sin(t * 0.6);
      ctx.save(); ctx.rotate(t * 0.012);  ctx.globalAlpha = 0.75 * pulse;
      ctx.drawImage(raySprite, -260 * k * 1.15, -260 * k * 1.15, 520 * k * 1.15, 520 * k * 1.15); ctx.restore();
      ctx.save(); ctx.rotate(-t * 0.02 + 1); ctx.globalAlpha = 0.55 * pulse;
      ctx.drawImage(raySprite, -260 * k * 0.85, -260 * k * 0.85, 520 * k * 0.85, 520 * k * 0.85); ctx.restore();
    }

    const halo = ctx.createRadialGradient(0, 0, 120 * k, 0, 0, 200 * k);   // faint 22° halo ring
    halo.addColorStop(0,   "rgba(255,255,255,0)");
    halo.addColorStop(0.5, "rgba(255,248,225,0.05)");
    halo.addColorStop(1,   "rgba(255,255,255,0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, 200 * k, 0, TAU); ctx.fill();
    ctx.restore();

    // lens-flare ghosts along the line to the middle of the screen (subtle, day only)
    if (p < 0.5 && warm < 0.5) {
      const tx = W * 0.5 - x, ty = H * 0.5 - y;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const [f, r, a] of [[0.35, 16, 0.045], [0.62, 28, 0.03], [0.95, 12, 0.045], [1.25, 40, 0.02]]) {
        const gx = x + tx * f, gy = y + ty * f;
        const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, r * k);
        gg.addColorStop(0, "rgba(255,225,170," + (a * (1 - p)) + ")");
        gg.addColorStop(0.8, "rgba(255,200,140," + (a * 0.6 * (1 - p)) + ")");
        gg.addColorStop(1, "rgba(255,200,140,0)");
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.arc(gx, gy, r * k, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    const r = 31 * (0.8 + 0.2 * k);                                     // the disc itself: white-hot centre
    const rim = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 1.9);
    rim.addColorStop(0, rgba(core, 0.85));
    rim.addColorStop(1, rgba(core, 0));
    ctx.fillStyle = rim;
    ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, TAU); ctx.fill();
    const disc = ctx.createRadialGradient(x, y, 0, x, y, r);
    disc.addColorStop(0,    "#ffffff");
    disc.addColorStop(0.65, rgba(mix([255, 252, 235], core, 0.4)));
    disc.addColorStop(1,    rgba(core));
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  /* =====================================================================
     MOON (unchanged)
     ===================================================================== */
  function drawMoon(t, p) {
    if (p < 0.005) return;
    const x = celX(), base = celY();
    const y = base + (1 - p) * (horizon - base + 200);
    const glow = ctx.createRadialGradient(x, y, 12, x, y, 150);
    glow.addColorStop(0, "rgba(190,210,255,.42)");
    glow.addColorStop(1, "rgba(190,210,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 160, y - 160, 320, 320);

    const disc = ctx.createRadialGradient(x - 8, y - 8, 4, x, y, 32);
    disc.addColorStop(0, "#fbfcff");
    disc.addColorStop(1, "#d3dcf2");
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(x, y, 30, 0, TAU); ctx.fill();

    ctx.fillStyle = "rgba(140,156,196,.35)";
    for (const [dx, dy, r] of [[-9, -6, 6], [8, 5, 7.5], [-3, 14, 4], [12, -12, 3.6]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, TAU); ctx.fill();
    }
  }

  function drawStars(t, p) {
    if (p < 0.02) return;
    ctx.fillStyle = "#fff";
    for (const s of stars) {
      const tw = 0.55 + 0.45 * Math.sin(t * s.tw + s.ph);
      ctx.globalAlpha = Math.pow(p, 1.6) * tw;
      ctx.beginPath();
      ctx.arc(s.u * W, s.v * (horizon - 30), s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSky(p) {
    const top = mix([166, 214, 242], [3, 7, 18], p);
    let bot = mix([234, 246, 252], [20, 36, 70], p);
    bot = mix(bot, [255, 150, 90], Math.sin(Math.PI * p) * 0.35);     // short sunrise/sunset tint
    const g = ctx.createLinearGradient(0, 0, 0, horizon + 40);
    g.addColorStop(0, rgba(top));
    g.addColorStop(1, rgba(bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  /* =====================================================================
     BIRDS – seagulls and swifts with articulated, two-segment wings
     Side view, facing +x. Each wing has an arm and a hand; the hand lags the arm,
     which gives the real "whip" of a wing-beat. Far wing is darker and a little behind.
     ===================================================================== */
  const GULL = {
    arm: 0.54, hand: 0.68, chord: 1.0, E0: 0.22, A: 0.78,
    wingNear: [[255, 255, 255], [229, 235, 240], [205, 213, 221]],
    wingFar:  [[226, 232, 238], [196, 205, 214], [172, 182, 193]],
    tip: [30, 36, 42], outline: "rgba(96,116,134,.38)",
    body: [[255, 255, 255], [222, 229, 236]], head: [252, 253, 255], beak: [247, 196, 66], tail: [240, 244, 248], gull: true,
  };
  const SWIFT = {
    arm: 0.50, hand: 0.92, chord: 0.5, E0: 0.10, A: 0.52,
    wingNear: [[44, 58, 72], [38, 50, 63], [30, 40, 52]],
    wingFar:  [[56, 70, 84], [48, 60, 74], [40, 52, 64]],
    tip: null, outline: "rgba(20,30,40,.0)",
    body: [[48, 62, 76], [30, 40, 52]], head: [40, 52, 64], beak: [30, 36, 40], tail: [34, 46, 58], gull: false,
  };

  const flyers = [];
  let nextFlyer = 0.5;

  function spawnFlyer(startX) {
    const dir = Math.random() < 0.5 ? -1 : 1;
    const gull = Math.random() < 0.55;
    const k = clamp(W / 1280, 0.7, 1);
    const base = {
      dir, gull, y: rnd(0.12, 0.6) * horizon,
      speed: gull ? rnd(40, 64) : rnd(85, 120),
      size: (gull ? rnd(24, 34) : rnd(17, 23)) * k,
      bob: rnd(0, TAU), bobAmp: rnd(3, 9),
      flap: gull ? rnd(1.5, 2.1) : rnd(4.5, 6.5),
      glide: rnd(0, TAU),
    };
    const x = startX !== undefined ? startX : (dir > 0 ? -80 : W + 80);
    if (gull) {
      flyers.push({ ...base, x, ph: rnd(0, TAU), oy: 0 });
    } else {
      const count = 3 + ((Math.random() * 3) | 0);                     // small flock in a loose V
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1, rank = Math.ceil(i / 2);
        flyers.push({ ...base, x: x - dir * rank * base.size * 2.3, oy: side * rank * base.size * 1.1,
                      ph: rnd(0, TAU), glide: base.glide + rnd(-0.3, 0.3), bob: rnd(0, TAU) });
      }
    }
  }

  function drawBird(f, t, alpha) {
    const sp = f.gull ? GULL : SWIFT;
    const S = f.size;
    const glideAmt = clamp(Math.max(0, Math.sin(t * 0.4 + f.glide)) * 1.8, 0, 1);   // gulls glide between bursts of flapping
    const amp = f.gull ? 0.18 + 0.82 * glideAmt : 1;
    const ph = t * f.flap * TAU + f.ph;
    const bob = -Math.sin(ph + 0.35) * 0.04 * S * amp + Math.sin(t * 0.7 + f.bob) * f.bobAmp;

    ctx.save();
    ctx.translate(f.x, f.y + f.oy + bob);
    ctx.scale(f.dir, 1);
    ctx.globalAlpha = alpha;
    ctx.lineJoin = "round";

    const pr = (e, L) => [-L * (0.06 + 0.30 * Math.cos(e)), -L * 0.95 * Math.sin(e) + L * 0.10 * Math.cos(e)];

    function wing(phs, far) {
      const e1 = sp.E0 + sp.A * amp * Math.sin(phs);
      const e2 = sp.E0 * 0.5 + sp.A * amp * 1.2 * Math.sin(phs - 1.05);       // hand lags the arm
      const arm = sp.arm * S, hand = sp.hand * S, cw = sp.chord;
      const ox = far ? -0.07 * S : 0, oy = far ? -0.01 * S : 0;
      const P0 = [0.04 * S + ox, -0.03 * S + oy];
      const a = pr(e1, arm), P1 = [P0[0] + a[0], P0[1] + a[1]];
      const b = pr(e2, hand), P2 = [P1[0] + b[0], P1[1] + b[1]];
      const R  = [P0[0] - 0.30 * S * cw, P0[1] + 0.03 * S];
      const Wt = [P1[0] - 0.17 * S * cw, P1[1] + 0.03 * S];
      const Tt = [P2[0] - 0.025 * S * cw, P2[1] + 0.008 * S];

      ctx.beginPath();
      ctx.moveTo(P0[0], P0[1]);
      ctx.quadraticCurveTo((P0[0] + P1[0]) / 2 + 0.05 * S, (P0[1] + P1[1]) / 2 - 0.015 * S, P1[0], P1[1]);
      ctx.quadraticCurveTo((P1[0] + P2[0]) / 2 + 0.04 * S, (P1[1] + P2[1]) / 2, P2[0], P2[1]);
      const nF = 4;                                                            // scalloped primary feathers
      for (let k = 0; k < nF; k++) {
        const x1 = lerp(Tt[0], Wt[0], (k + 1) / nF), y1 = lerp(Tt[1], Wt[1], (k + 1) / nF);
        const cx = lerp(Tt[0], Wt[0], (k + 0.5) / nF) - 0.03 * S * cw, cy = lerp(Tt[1], Wt[1], (k + 0.5) / nF) + 0.025 * S;
        ctx.quadraticCurveTo(cx, cy, x1, y1);
      }
      ctx.quadraticCurveTo((Wt[0] + R[0]) / 2 - 0.02 * S, (Wt[1] + R[1]) / 2 + 0.03 * S, R[0], R[1]);
      ctx.closePath();

      const pal = far ? sp.wingFar : sp.wingNear;
      const gr = ctx.createLinearGradient(P0[0], P0[1], P2[0], P2[1]);
      gr.addColorStop(0, rgba(pal[0])); gr.addColorStop(0.55, rgba(pal[1])); gr.addColorStop(1, rgba(pal[2]));
      ctx.fillStyle = gr;
      ctx.fill();
      if (sp.outline) { ctx.lineWidth = Math.max(0.5, S * 0.016); ctx.strokeStyle = sp.outline; ctx.stroke(); }

      if (sp.tip) {                                                            // black gull wing-tips
        const Q = [lerp(P1[0], P2[0], 0.45), lerp(P1[1], P2[1], 0.45)];
        const Z = [lerp(Tt[0], Wt[0], 0.6), lerp(Tt[1], Wt[1], 0.6)];
        ctx.beginPath(); ctx.moveTo(Q[0], Q[1]); ctx.lineTo(P2[0], P2[1]); ctx.lineTo(Tt[0], Tt[1]); ctx.lineTo(Z[0], Z[1]); ctx.closePath();
        ctx.fillStyle = rgba(sp.tip, far ? 0.8 : 0.92);
        ctx.fill();
      }
    }

    // tail
    ctx.fillStyle = rgba(sp.tail);
    ctx.beginPath();
    if (sp.gull) { ctx.moveTo(-0.26 * S, -0.02 * S); ctx.lineTo(-0.68 * S, -0.045 * S); ctx.lineTo(-0.66 * S, 0.05 * S); ctx.lineTo(-0.26 * S, 0.06 * S); }
    else         { ctx.moveTo(-0.26 * S, -0.02 * S); ctx.lineTo(-0.74 * S, -0.09 * S); ctx.lineTo(-0.56 * S, 0.0); ctx.lineTo(-0.74 * S, 0.09 * S); ctx.lineTo(-0.26 * S, 0.06 * S); }
    ctx.closePath(); ctx.fill();

    wing(ph - 0.35, true);                                                     // far wing behind the body

    const bg = ctx.createLinearGradient(0, -0.11 * S, 0, 0.12 * S);            // body + head
    bg.addColorStop(0, rgba(sp.body[0])); bg.addColorStop(1, rgba(sp.body[1]));
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.ellipse(0.04 * S, 0.0, 0.42 * S, sp.gull ? 0.115 * S : 0.085 * S, -0.04, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(sp.head);
    ctx.beginPath(); ctx.arc(0.43 * S, -0.05 * S, 0.088 * S, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(sp.beak);
    ctx.beginPath(); ctx.moveTo(0.49 * S, -0.075 * S); ctx.lineTo(0.66 * S, -0.045 * S); ctx.lineTo(0.49 * S, -0.03 * S); ctx.closePath(); ctx.fill();
    if (sp.gull) {
      ctx.fillStyle = "rgba(30,34,38,.85)";
      ctx.beginPath(); ctx.arc(0.455 * S, -0.06 * S, Math.max(0.6, 0.012 * S), 0, TAU); ctx.fill();
      ctx.strokeStyle = "rgba(232,150,70,.85)"; ctx.lineWidth = Math.max(0.5, 0.02 * S);   // tucked legs
      ctx.beginPath(); ctx.moveTo(0.0, 0.1 * S); ctx.lineTo(-0.12 * S, 0.15 * S); ctx.moveTo(0.06 * S, 0.1 * S); ctx.lineTo(-0.05 * S, 0.16 * S); ctx.stroke();
    }

    wing(ph, false);                                                           // near wing in front
    ctx.restore();
  }

  function drawFlyers(t, p) {
    const alpha = 1 - clamp(p * 2.5, 0, 1);
    if (alpha <= 0.01) return;
    for (const f of flyers) drawBird(f, t, alpha);
  }

  /* =====================================================================
     MAIN LOOP
     ===================================================================== */
  let clock = 0, last = performance.now();

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!REDUCED) clock += dt;

    const target = night ? 1 : 0;                                      // ease towards the chosen theme (~1 s)
    phase += (target - phase) * (1 - Math.exp(-3.2 * dt));
    if (Math.abs(target - phase) < 0.002) phase = target;
    window.ltPhase = phase;

    if (!REDUCED) {
      if (phase < 0.3) {
        nextFlyer -= dt;
        if (nextFlyer <= 0 && flyers.length < 14) { spawnFlyer(); nextFlyer = rnd(2.5, 6); }
      }
      for (let i = flyers.length - 1; i >= 0; i--) {
        const f = flyers[i];
        f.x += f.dir * f.speed * dt;
        if ((f.dir > 0 && f.x > W + 120) || (f.dir < 0 && f.x < -120)) flyers.splice(i, 1);
      }
    }

    ctx.clearRect(0, 0, W, H);
    drawSky(phase);

    ctx.save();                                                         // sun and moon set behind the horizon
    ctx.beginPath(); ctx.rect(0, 0, W, horizon); ctx.clip();
    drawStars(clock, phase);
    drawSun(clock, phase);
    drawMoon(clock, phase);
    ctx.restore();

    drawClouds(clock, phase);
    drawFlyers(clock, phase);

    requestAnimationFrame(frame);
  }

  /* =====================================================================
     TOGGLE BUTTON
     ===================================================================== */
  const MOON_ICON = '<path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.8 6.8 0 0 0 9.7 9.7Z"></path>';
  const SUN_ICON =
    '<circle cx="12" cy="12" r="4"></circle>' +
    '<path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"></path>';

  function applyTheme(isNight, save) {
    night = isNight;
    root.setAttribute("data-theme", night ? "dark" : "light");
    if (button) {
      button.setAttribute("aria-pressed", String(night));
      button.setAttribute("aria-label", night ? "Switch to day" : "Switch to night");
      button.querySelector("svg").innerHTML = night ? SUN_ICON : MOON_ICON;
    }
    if (save) { try { localStorage.setItem("lt-theme", night ? "dark" : "light"); } catch (_) {} }
  }

  if (button) button.addEventListener("click", () => applyTheme(!night, true));

  window.addEventListener("resize", resize);
  resize();
  buildRays();
  buildSprites();
  applyTheme(night, false);
  if (!night && !REDUCED) { spawnFlyer(W * 0.3); spawnFlyer(W * 0.75); }    // a couple already in the air
  requestAnimationFrame(frame);
})();
