/**
 * Jade Wave & Dolphins Actors Controller — Studio Ghibli Living Ocean Pod & Spindrift Spray
 * Drives two crisp 2D Canvas GPU textures aligned 1:1 with `jadewave-plate.webp` aspect-cover UVs:
 *   1. `underTexture` — Pod of 2-4 graceful hand-painted Studio Ghibli dolphins swimming rightward
 *                       INSIDE the glowing translucent emerald barrel wave at layered depths
 *                       (foreground hero dolphin + deeper ghostly jade-tinted companions +
 *                       subtle slipstream micro-bubbles & nighttime bioluminescent wakes!).
 *   2. `overTexture`  — Continuous feathery offshore-wind spindrift mist plumes & sparkling spray
 *                       droplets peeling up-left off the curling wave crest + an occasional
 *                       playful breaching dolphin arcing gracefully out over the wave lip!
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp  = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const rand = (seed) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

// 2x2 dolphin sprite atlas (1024x1024):
// 0 = glide tail-up, 1 = glide tail-down, 2 = upward breach arc, 3 = downward re-entry dive
const DOLPHIN_CELLS = [
  { sx: 0,   sy: 0,   sw: 512, sh: 512 },
  { sx: 512, sy: 0,   sw: 512, sh: 512 },
  { sx: 0,   sy: 512, sw: 512, sh: 512 },
  { sx: 512, sy: 512, sw: 512, sh: 512 }
];

function createDynamicTexture(gl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  return tex;
}

// Exact crest curve matching jadewave-shader.js `evalWaveCrestV(u)`
function evalWaveCrestV(u) {
  const arch = -0.055 * Math.exp(-Math.pow((u - 0.44) / 0.24, 2));
  const slope = lerp(0.395, 0.448, sstep(0.05, 0.96, u));
  return slope + arch;
}

export function createJadeWaveActorsController(gl, onReady) {
  const underCanvas = document.createElement('canvas');
  const overCanvas  = document.createElement('canvas');
  underCanvas.width = 640;
  underCanvas.height = 360;
  overCanvas.width = 640;
  overCanvas.height = 360;

  const uCtx = underCanvas.getContext('2d', { alpha: true });
  const oCtx = overCanvas.getContext('2d', { alpha: true });

  const underTexture = createDynamicTexture(gl);
  const overTexture  = createDynamicTexture(gl);

  let atlasImg = null;
  let atlasReady = false;

  let viewW = 1280;
  let viewH = 720;
  let scale = 0.5;
  let lastSimT = 0;

  // Pod of 4 dolphins (count slider shows first 1..4) — layered depths inside the jade barrel!
  const pod = [
    // 0: Hero foreground dolphin gliding boldly right behind the crystal glass wall
    { u: 0.56, baseV: 0.615, ampV: 0.032, speed: 0.044, sizeFactor: 0.225, alpha: 0.95, strokeFreq: 2.35, phase: 0.2, trail: [] },
    // 1: Deeper companion dolphin swimming softly behind & slightly lower-left (exact iconic photo pairing!)
    { u: 0.37, baseV: 0.665, ampV: 0.026, speed: 0.038, sizeFactor: 0.185, alpha: 0.64, strokeFreq: 2.10, phase: 2.4, trail: [] },
    // 2: Mid-depth graceful swimmer cruising higher near the glowing emerald crest
    { u: 0.84, baseV: 0.555, ampV: 0.028, speed: 0.041, sizeFactor: 0.155, alpha: 0.74, strokeFreq: 2.55, phase: 4.1, trail: [] },
    // 3: Distant deep-jade silhouette gliding serenely through the back of the wave
    { u: 0.18, baseV: 0.640, ampV: 0.022, speed: 0.034, sizeFactor: 0.138, alpha: 0.48, strokeFreq: 1.95, phase: 5.3, trail: [] }
  ];

  // Occasional playful breaching dolphin leaping gracefully above the wave crest!
  const breacher = {
    active: false,
    cooldown: 6.5,     // First breach happens gently ~6.5s after opening so user sees it early!
    t: 0,
    dur: 2.15,
    startU: 0.44,
    spanU: 0.22,
    peakLift: 0.20,
    sizeFactor: 0.205,
    splashes: []
  };

  // Continuous feathery windswept spindrift mist puffs & spray droplets peeling off the curling crest
  const mistPuffs = [];
  for (let i = 0; i < 24; i++) {
    mistPuffs.push({
      u: 0.05 + rand(i * 19.3) * 0.48,
      v: 0.34 + rand(i * 31.7) * 0.10,
      age: rand(i * 47.1),
      life: 2.4 + rand(i * 13.9) * 2.2,
      vx: -(0.032 + rand(i * 29.1) * 0.034),
      vy: -(0.024 + rand(i * 41.3) * 0.026),
      rad: 0.032 + rand(i * 53.7) * 0.044,
      rot: rand(i * 67.3) * Math.PI * 2
    });
  }

  const droplets = [];
  for (let i = 0; i < 38; i++) {
    droplets.push({
      u: 0.04 + rand(i * 11.7 + 7) * 0.56,
      v: 0.35 + rand(i * 23.3 + 3) * 0.09,
      age: rand(i * 37.9),
      life: 1.3 + rand(i * 17.1) * 1.6,
      vx: -(0.048 + rand(i * 43.1) * 0.055),
      vy: -(0.035 + rand(i * 59.3) * 0.042),
      r: 1.1 + rand(i * 71.7) * 2.2
    });
  }

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    atlasImg = img;
    atlasReady = true;
    onReady?.();
  };
  img.onerror = () => console.warn('[jadewave] dolphin atlas failed to load');
  img.src = 'assets/jadewave-dolphins-atlas.webp?v=jw1';

  // Exact inverse of `screenToPlateUv` in jadewave-shader.js so actors map 1:1 onto painted wave geometry!
  function plateToCanvasXY(u, v) {
    const texAsp = 16 / 9;
    const scrAsp = viewW / Math.max(1, viewH);
    let sx = u;
    let sy = v;
    if (scrAsp > texAsp) {
      const sc = texAsp / scrAsp;
      sy = (v - 0.5) / sc + 0.5;
    } else {
      const sc = scrAsp / texAsp;
      sx = (u - 0.5) / sc + 0.5;
    }
    return {
      x: sx * underCanvas.width,
      y: sy * underCanvas.height
    };
  }

  function resize(W, H, dpr = 1) {
    viewW = Math.max(1, W);
    viewH = Math.max(1, H);
    const targetW = Math.min(1600, Math.max(640, Math.round(viewW * Math.min(dpr, 1.25))));
    const targetH = Math.max(360, Math.round(targetW * (viewH / viewW)));
    scale = targetW / viewW;
    if (underCanvas.width !== targetW || underCanvas.height !== targetH) {
      underCanvas.width = targetW;
      underCanvas.height = targetH;
      overCanvas.width = targetW;
      overCanvas.height = targetH;
    }
  }

  function drawDolphinCell(ctx, cellIdx, x, y, sizePx, angle, alpha, flexY = 1.0) {
    if (!atlasReady || alpha <= 0.005) return;
    const cell = DOLPHIN_CELLS[cellIdx];
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(1.0, flexY);
    ctx.drawImage(atlasImg, cell.sx, cell.sy, cell.sw, cell.sh, -sizePx * 0.5, -sizePx * 0.5, sizePx, sizePx);
    ctx.restore();
  }

  function spawnBreachSplash(u, v, count, spread) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.20 + rand(i * 19.7 + u * 97) * 0.65);
      const spd = (0.045 + rand(i * 31.3 + v * 53) * 0.085) * spread;
      breacher.splashes.push({
        u,
        v,
        vx: Math.cos(ang) * spd - 0.018,
        vy: Math.sin(ang) * spd * 1.45,
        age: 0,
        life: 0.65 + rand(i * 43.1) * 0.55,
        r: (2.0 + rand(i * 61.9) * 3.8)
      });
    }
  }

  function updateAndRender(simT, waveT, sampleIconSdf, opts = {}) {
    const showDolphins = opts.showDolphins ?? 1;
    const dolphinCount = clamp(Math.round(opts.dolphinCount ?? 3), 1, 4);
    const showBreach   = opts.showBreach ?? 1;
    const sprayAmp     = clamp(opts.spray ?? 0.85, 0, 1.5);
    const flow         = Math.max(0, opts.flow ?? 1.0);
    const adaptive     = opts.adaptive ?? 1;

    const dt = clamp(simT - lastSimT, 0, 0.06);
    lastSimT = simT;
    const fDt = dt * flow;

    const minDim = Math.min(underCanvas.width, underCanvas.height);

    // =========================================================================
    // 1. UNDER LAYER: Pod of Graceful Dolphins Gliding INSIDE the Jade Barrel!
    // =========================================================================
    uCtx.clearRect(0, 0, underCanvas.width, underCanvas.height);

    if (showDolphins >= 0.5 && atlasReady) {
      // Draw deeper dolphins FIRST so foreground hero dolphin cleanly overlaps deeper companions!
      const activeIndices = [];
      for (let i = 0; i < dolphinCount; i++) activeIndices.push(i);
      activeIndices.sort((a, b) => pod[a].alpha - pod[b].alpha);

      for (const idx of activeIndices) {
        const d = pod[idx];
        d.u += d.speed * fDt;
        if (d.u > 1.14) {
          d.u = 0.04 - rand(simT * 13.7 + idx * 7.3) * 0.08;
          d.trail.length = 0;
        }

        // Smooth organic swimming arc inside the glowing green barrel wall
        const swimWave = Math.sin(waveT * 0.88 + d.phase);
        const swimDeriv = Math.cos(waveT * 0.88 + d.phase) * 0.88 * d.ampV;
        let v = d.baseV + swimWave * d.ampV;

        // Gentle adaptive icon avoidance: nudge swim lane slightly away from desktop icon clusters!
        if (adaptive >= 0.5 && sampleIconSdf) {
          const posProbe = plateToCanvasXY(d.u, v);
          const cssX = posProbe.x / Math.max(0.01, scale);
          const cssY = posProbe.y / Math.max(0.01, scale);
          const sHere = sampleIconSdf(cssX, cssY);
          if (sHere < 24) {
            const sUp = sampleIconSdf(cssX, cssY - 28);
            const sDn = sampleIconSdf(cssX, cssY + 28);
            const nudge = (sUp > sDn ? -1 : 1) * sstep(24, -22, sHere) * 0.042;
            v += nudge;
          }
        }

        // Keep strictly tucked inside the emerald wave wall bounds
        const crestV = evalWaveCrestV(clamp(d.u, 0.05, 0.98));
        v = clamp(v, crestV + 0.095, 0.725);

        const pt = plateToCanvasXY(d.u, v);
        const sz = minDim * d.sizeFactor;

        // Record subtle slipstream micro-bubble trail behind tail fluke
        if (fDt > 0.001) {
          d.trail.push({ u: d.u - 0.036 * (d.sizeFactor / 0.22), v: v + 0.004, age: 0 });
          if (d.trail.length > 14) d.trail.shift();
        }
        for (let k = d.trail.length - 1; k >= 0; k--) {
          d.trail[k].age += fDt;
          d.trail[k].v -= 0.008 * fDt; // tiny bubbles rise softly toward the curling crest!
          if (d.trail[k].age > 1.25) d.trail.splice(k, 1);
        }

        // Draw silky slipstream micro-bubbles & faint turquoise wake behind tail
        for (let k = 0; k < d.trail.length; k++) {
          const tr = d.trail[k];
          const lifeFrac = 1.0 - tr.age / 1.25;
          const tp = plateToCanvasXY(tr.u, tr.v);
          const br = (1.6 + lifeFrac * 2.6) * (d.sizeFactor / 0.22) * scale;
          uCtx.fillStyle = `rgba(178, 246, 238, ${(lifeFrac * lifeFrac * 0.34 * d.alpha).toFixed(3)})`;
          uCtx.beginPath();
          uCtx.arc(tp.x, tp.y, br, 0, Math.PI * 2);
          uCtx.fill();
        }

        // Snappy Studio Ghibli swim-stroke cross-blend between Cell 0 (tail up) & Cell 1 (tail down)!
        const strokeOsc = 0.5 + 0.5 * Math.sin(waveT * d.strokeFreq + d.phase);
        const blend = sstep(0.30, 0.70, strokeOsc);
        const pitch = clamp(Math.atan2(swimDeriv * 0.55, d.speed) * 0.52, -0.22, 0.22);
        const flexY = 1.0 + Math.cos(waveT * d.strokeFreq + d.phase) * 0.025;

        // Smooth entrance/exit fade near left cave shadow and right frame border
        const edgeFade = sstep(0.06, 0.21, d.u) * sstep(1.12, 0.98, d.u);
        const alphaNow = d.alpha * edgeFade;

        if (blend < 0.99) {
          drawDolphinCell(uCtx, 0, pt.x, pt.y, sz, pitch, alphaNow * (1.0 - blend), flexY);
        }
        if (blend > 0.01) {
          drawDolphinCell(uCtx, 1, pt.x, pt.y, sz, pitch, alphaNow * blend, flexY);
        }
      }
    }

    // =========================================================================
    // 2. OVER LAYER: Windswept Offshore Spindrift Mist + Playful Breaching Dolphin!
    // =========================================================================
    oCtx.clearRect(0, 0, overCanvas.width, overCanvas.height);

    // (A) Continuous Feathery Offshore Spindrift Mist Puffs peeling up-left off the curling crest!
    if (sprayAmp > 0.01) {
      for (let i = 0; i < mistPuffs.length; i++) {
        const m = mistPuffs[i];
        m.age += fDt / m.life;
        if (m.age >= 1.0) {
          m.age -= 1.0;
          const seed = simT * 7.3 + i * 29.1;
          m.u = 0.04 + Math.pow(rand(seed), 1.35) * 0.48; // denser along left dramatic breaking crest!
          m.v = evalWaveCrestV(m.u) + (rand(seed + 5.1) - 0.35) * 0.045;
          m.rot = rand(seed + 11.7) * Math.PI * 2;
        }
        const curU = m.u + m.vx * m.age * m.life;
        const curV = m.v + m.vy * m.age * m.life - 0.015 * m.age * m.age;
        const env = Math.sin(m.age * Math.PI);
        const alpha = env * env * 0.24 * clamp(sprayAmp, 0, 1.35);
        if (alpha < 0.006) continue;

        const pt = plateToCanvasXY(curU, curV);
        const rx = minDim * m.rad * (0.75 + m.age * 0.95) * 1.45;
        const ry = minDim * m.rad * (0.55 + m.age * 0.72) * 0.72;

        oCtx.save();
        oCtx.translate(pt.x, pt.y);
        oCtx.rotate(-0.48 + (m.rot - Math.PI) * 0.06); // swept up-left by offshore breeze!
        const grad = oCtx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
        grad.addColorStop(0, `rgba(244, 252, 255, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.52, `rgba(210, 242, 248, ${(alpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(186, 232, 242, 0)');
        oCtx.fillStyle = grad;
        oCtx.scale(1.0, ry / Math.max(1, rx));
        oCtx.beginPath();
        oCtx.arc(0, 0, rx, 0, Math.PI * 2);
        oCtx.fill();
        oCtx.restore();
      }

      // (B) Crisp Hand-Painted Gouache Spray Droplets peeling off the crest!
      for (let i = 0; i < droplets.length; i++) {
        const dr = droplets[i];
        dr.age += fDt / dr.life;
        if (dr.age >= 1.0) {
          dr.age -= 1.0;
          const seed = simT * 11.9 + i * 17.3;
          dr.u = 0.04 + Math.pow(rand(seed), 1.25) * 0.54;
          dr.v = evalWaveCrestV(dr.u) + (rand(seed + 3.7) - 0.5) * 0.03;
        }
        const tLoc = dr.age * dr.life;
        const curU = dr.u + dr.vx * tLoc;
        const curV = dr.v + dr.vy * tLoc + 0.022 * tLoc * tLoc;
        const env = Math.sin(dr.age * Math.PI);
        const alpha = env * 0.62 * clamp(sprayAmp, 0, 1.35);
        if (alpha < 0.01) continue;

        const pt = plateToCanvasXY(curU, curV);
        const rad = dr.r * scale * (0.65 + 0.35 * env);
        oCtx.fillStyle = `rgba(248, 253, 255, ${alpha.toFixed(3)})`;
        oCtx.beginPath();
        oCtx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        oCtx.fill();
      }
    }

    // (C) Occasional Playful Breaching Dolphin leaping gracefully out over the wave lip!
    if (showDolphins >= 0.5 && showBreach >= 0.5 && atlasReady) {
      if (!breacher.active) {
        breacher.cooldown -= fDt;
        if (breacher.cooldown <= 0) {
          breacher.active = true;
          breacher.t = 0;
          breacher.startU = 0.36 + rand(simT * 9.7) * 0.24;
          breacher.spanU = 0.20 + rand(simT * 17.3) * 0.07;
          breacher.peakLift = 0.17 + rand(simT * 23.1) * 0.05;
          spawnBreachSplash(breacher.startU + 0.02, evalWaveCrestV(breacher.startU) + 0.01, 14, 1.0);
        }
      } else {
        const prevFrac = breacher.t / breacher.dur;
        breacher.t += fDt;
        const frac = breacher.t / breacher.dur;

        if (prevFrac < 0.88 && frac >= 0.88) {
          const endU = breacher.startU + breacher.spanU;
          spawnBreachSplash(endU, evalWaveCrestV(endU) + 0.02, 18, 1.15);
        }

        if (frac >= 1.0) {
          breacher.active = false;
          breacher.cooldown = 13.5 + rand(simT * 31.7) * 8.5;
        } else {
          // Graceful parabolic arc launching out of the crest and plunging nose-first back in!
          const curU = breacher.startU + breacher.spanU * frac;
          const baseV = evalWaveCrestV(curU) + 0.04;
          const arcY = 4.0 * frac * (1.0 - frac); // 0 -> 1 -> 0
          const curV = baseV - breacher.peakLift * arcY;

          // Clip smoothly as it emerges from & re-enters the wave crest lip!
          const crestFade = sstep(0.02, 0.14, frac) * sstep(0.99, 0.85, frac);
          const pt = plateToCanvasXY(curU, curV);
          const sz = minDim * breacher.sizeFactor;

          // Smooth cross-blend from Cell 2 (upward breach pose) -> Cell 3 (downward re-entry pose) near apex!
          const diveMix = sstep(0.36, 0.66, frac);
          const rotUp = lerp(-0.12, 0.22, sstep(0.0, 0.5, frac));
          const rotDn = lerp(-0.18, 0.16, sstep(0.5, 1.0, frac));

          if (diveMix < 0.99) {
            drawDolphinCell(oCtx, 2, pt.x, pt.y, sz, rotUp, crestFade * (1.0 - diveMix));
          }
          if (diveMix > 0.01) {
            drawDolphinCell(oCtx, 3, pt.x, pt.y, sz, rotDn, crestFade * diveMix);
          }
        }
      }

      // Render breach splash droplets (hand-painted gouache cream-white spray fan!)
      for (let i = breacher.splashes.length - 1; i >= 0; i--) {
        const sp = breacher.splashes[i];
        sp.age += fDt;
        if (sp.age >= sp.life) {
          breacher.splashes.splice(i, 1);
          continue;
        }
        sp.u += sp.vx * fDt;
        sp.v += sp.vy * fDt;
        sp.vy += 0.26 * fDt; // crisp gravity arc
        const lf = 1.0 - sp.age / sp.life;
        const pt = plateToCanvasXY(sp.u, sp.v);
        oCtx.fillStyle = `rgba(246, 253, 255, ${(lf * 0.85).toFixed(3)})`;
        oCtx.beginPath();
        oCtx.arc(pt.x, pt.y, sp.r * scale * (0.45 + 0.55 * lf), 0, Math.PI * 2);
        oCtx.fill();
      }
    }

    // Upload both premultiplied textures cleanly to GPU
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

    gl.bindTexture(gl.TEXTURE_2D, underTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, underCanvas);

    gl.bindTexture(gl.TEXTURE_2D, overTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, overCanvas);

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  return {
    underTexture,
    overTexture,
    resize,
    updateAndRender
  };
}
