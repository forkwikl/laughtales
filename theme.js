/* LaughTale – day / night sky + theme toggle
 *
 * Draws the sky behind the existing sea canvases:
 *   day   → pale sky, sun, drifting white clouds, seagulls and small birds
 *   night → deep sky, stars, moon, dark clouds passing in front of the moon
 * Shares window.ltPhase (0 = day … 1 = night) with the sea script in index.html,
 * which uses it to darken the water and to tint the fish and dolphins.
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
    // same height formula the sea canvases use in index.html
    const seaH = Math.round(Math.min(300, Math.max(190, H * 0.34)));
    horizon = H - seaH * 0.64 + 10;      // just under the top edge of the far swell
  }

  const celX = () => clamp(W * 0.78, 80, W - 80);
  const celY = () => clamp(H * 0.2, 120, 220);

  /* ---------- stars ---------- */
  const stars = Array.from({ length: 95 }, () => ({
    u: Math.random(), v: Math.random() * 0.92,
    r: rnd(0.5, 1.6), tw: rnd(0.6, 2.2), ph: rnd(0, TAU),
  }));

  /* ---------- clouds ---------- */
  function makeCloud(yFrac, scale, speed, u, moon) {
    const puffs = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), arch = Math.sin(k * Math.PI);
      puffs.push({ dx: (k - 0.5) * 150, dy: -arch * rnd(12, 26), r: rnd(19, 30) * (0.62 + 0.55 * arch) });
    }
    for (const dx of [-52, -22, 8, 38, 60]) puffs.push({ dx, dy: 9, r: 17 });
    return { yFrac, scale, speed, u, moon: !!moon, puffs };
  }
  const clouds = [
    makeCloud(0.00, 1.45, 8,  0.62, true),   // always drifts across the moon's height
    makeCloud(0.20, 1.00, 11, 0.12),
    makeCloud(0.52, 1.25, 7,  0.40),
    makeCloud(0.10, 0.80, 14, 0.85),
    makeCloud(0.38, 0.90, 10, 0.95),
    makeCloud(0.70, 0.70, 6,  0.25),
  ];

  /* ---------- birds & seagulls (day only) ---------- */
  const flyers = [];
  let nextFlyer = 0.5;

  function spawnFlyer(startX) {
    const dir = Math.random() < 0.5 ? -1 : 1;
    const gull = Math.random() < 0.55;
    const y = rnd(0.12, 0.62) * horizon;
    const base = {
      dir, gull, y,
      speed: gull ? rnd(46, 72) : rnd(80, 115),
      size: gull ? rnd(15, 22) : rnd(7, 10),
      bob: rnd(0, TAU), bobAmp: rnd(4, 12),
      flap: gull ? rnd(2.4, 3.4) : rnd(7, 10),
    };
    const x = startX !== undefined ? startX : (dir > 0 ? -60 : W + 60);
    if (gull) {
      flyers.push({ ...base, x, ph: rnd(0, TAU), glide: rnd(0, TAU), ox: 0, oy: 0 });
    } else {
      const count = 3 + ((Math.random() * 3) | 0);     // small flock in a loose V
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1, rank = Math.ceil(i / 2);
        flyers.push({ ...base, x: x - dir * rank * 20, ph: rnd(0, TAU), glide: rnd(0, TAU), ox: 0, oy: side * rank * 8 });
      }
    }
  }

  function drawFlyer(f, t, alpha) {
    const s = f.size;
    const amp = f.gull ? 0.3 + 0.7 * Math.max(0, Math.sin(t * 0.5 + f.glide)) : 1;   // gulls glide between flaps
    const flapV = Math.sin(t * f.flap * TAU * 0.5 + f.ph) * amp;
    const tipY = -flapV * s * 0.6;
    const y = f.y + f.oy + Math.sin(t * 0.7 + f.bob) * f.bobAmp;

    ctx.save();
    ctx.translate(f.x, y);
    ctx.scale(f.dir, 1);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const wing = () => {
      ctx.beginPath();
      ctx.moveTo(-s, tipY);
      ctx.quadraticCurveTo(-s * 0.5, tipY - s * 0.45, 0, 0);
      ctx.quadraticCurveTo(s * 0.5, tipY - s * 0.45, s, tipY);
    };
    if (f.gull) {
      wing(); ctx.lineWidth = s * 0.30; ctx.strokeStyle = "rgba(120,146,166," + (0.55 * alpha) + ")"; ctx.stroke();
      wing(); ctx.lineWidth = s * 0.17; ctx.strokeStyle = "rgba(255,255,255," + alpha + ")"; ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255," + alpha + ")";
      ctx.beginPath(); ctx.ellipse(s * 0.05, s * 0.06, s * 0.22, s * 0.1, 0, 0, TAU); ctx.fill();
    } else {
      wing(); ctx.lineWidth = Math.max(1.4, s * 0.2); ctx.strokeStyle = "rgba(38,56,72," + (0.9 * alpha) + ")"; ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- drawing ---------- */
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

  function drawSun(t, p) {
    if (p > 0.995) return;
    const x = celX(), base = celY();
    const y = base + p * (horizon - base + 200);
    const glow = ctx.createRadialGradient(x, y, 10, x, y, 140);
    glow.addColorStop(0, "rgba(255,230,150,.65)");
    glow.addColorStop(1, "rgba(255,230,150,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 150, y - 150, 300, 300);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 0.06);
    ctx.strokeStyle = "rgba(255,208,92,.8)";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU, long = i % 2 ? 60 : 68;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 45, Math.sin(a) * 45);
      ctx.lineTo(Math.cos(a) * long, Math.sin(a) * long);
      ctx.stroke();
    }
    ctx.restore();

    const disc = ctx.createRadialGradient(x - 8, y - 8, 4, x, y, 36);
    disc.addColorStop(0, "#fff6bf");
    disc.addColorStop(1, "#ffc94a");
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(x, y, 35, 0, TAU); ctx.fill();
  }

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

    ctx.fillStyle = "rgba(140,156,196,.35)";       // craters
    for (const [dx, dy, r] of [[-9, -6, 6], [8, 5, 7.5], [-3, 14, 4], [12, -12, 3.6]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, TAU); ctx.fill();
    }
  }

  function drawClouds(t, p) {
    const span = W + 420;
    const fill = mix([255, 255, 255], [22, 32, 60], p), fa = lerp(0.95, 0.92, p);
    const back = mix([158, 194, 222], [128, 148, 198], p), ba = lerp(0.42, 0.22, p);
    const offY = lerp(7, -3, p);

    for (const c of clouds) {
      const x = ((c.u * span + t * c.speed) % span) - 210;
      const y = c.moon ? celY() + 4 : 34 + c.yFrac * Math.max(60, horizon - 150);
      const path = () => {
        ctx.beginPath();
        for (const q of c.puffs) {
          const cx = x + q.dx * c.scale, cy = y + q.dy * c.scale;
          ctx.moveTo(cx + q.r * c.scale, cy);
          ctx.arc(cx, cy, q.r * c.scale, 0, TAU);
        }
      };
      ctx.save();
      ctx.translate(0, offY);
      path(); ctx.fillStyle = rgba(back, ba); ctx.fill();
      ctx.restore();
      path(); ctx.fillStyle = rgba(fill, fa); ctx.fill();
    }
  }

  function drawFlyers(t, p) {
    const alpha = 1 - clamp(p * 2.5, 0, 1);
    if (alpha <= 0.01) return;
    for (const f of flyers) drawFlyer(f, t, alpha);
  }

  /* ---------- main loop ---------- */
  let clock = 0, last = performance.now();

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!REDUCED) clock += dt;

    // ease towards the chosen theme (~1 s)
    const target = night ? 1 : 0;
    phase += (target - phase) * (1 - Math.exp(-3.2 * dt));
    if (Math.abs(target - phase) < 0.002) phase = target;
    window.ltPhase = phase;

    // birds appear only in daylight
    if (!REDUCED) {
      if (phase < 0.3) {
        nextFlyer -= dt;
        if (nextFlyer <= 0 && flyers.length < 14) { spawnFlyer(); nextFlyer = rnd(2.5, 6); }
      }
      for (let i = flyers.length - 1; i >= 0; i--) {
        const f = flyers[i];
        f.x += f.dir * f.speed * dt;
        if ((f.dir > 0 && f.x > W + 80) || (f.dir < 0 && f.x < -80)) flyers.splice(i, 1);
      }
    }

    ctx.clearRect(0, 0, W, H);
    drawSky(phase);

    ctx.save();                                   // sun and moon set behind the horizon
    ctx.beginPath(); ctx.rect(0, 0, W, horizon); ctx.clip();
    drawStars(clock, phase);
    drawSun(clock, phase);
    drawMoon(clock, phase);
    ctx.restore();

    drawClouds(clock, phase);
    drawFlyers(clock, phase);

    requestAnimationFrame(frame);
  }

  /* ---------- toggle button ---------- */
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
  applyTheme(night, false);
  if (!night && !REDUCED) { spawnFlyer(W * 0.3); spawnFlyer(W * 0.75); }   // a couple already in the air
  requestAnimationFrame(frame);
})();
