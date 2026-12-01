/**
 * Jade Wave & Dolphins Actors Controller — Studio Ghibli Living Ocean Pod & Dorsal-Fin Surface Slice
 * Drives two crisp 2D Canvas GPU textures aligned 1:1 with `jadewave-plate.webp` aspect-cover UVs:
 *   1. `underTexture` — Pod of 1-4 graceful hand-painted Studio Ghibli dolphins gliding smoothly
 *                       in the iconic lower-middle translucent emerald wave pocket (`v ~ 0.63..0.72`),
 *                       with layered depth transparency (crisp foreground hero dolphin + softer
 *                       deeper jade-tinted companion dolphin + subtle tail micro-bubbles).
 *   2. `overTexture`  — Crisp dorsal-fin tip slicing cleanly through the front glass wave face
 *                       (throwing a delicate, lively white gouache water-spray rooster-tail &
 *                       sparkling droplets straight off the dorsal fin tip!) + continuous feathery
 *                       offshore-wind spindrift mist plumes peeling up-left off the curling crest.
 *                       Zero jumping/breaching out of the wave!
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

// 2x2 dolphin sprite atlas (1024x1024): Cell 0 = glide tail-up, Cell 1 = glide tail-down
// Exact measured normalized dorsal-fin tip offsets from cell center (256, 256):
//   Cell 0: (-0.0312, -0.1230), Cell 1: (-0.0508, -0.1562)
const DOLPHIN_CELLS = [
  { sx: 0,   sy: 0, sw: 512, sh: 512, finX: -0.0312, finY: -0.1230 },
  { sx: 512, sy: 0, sw: 512, sh: 512, finX: -0.0508, finY: -0.1562 }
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

  // Pod of 4 dolphins (default dolphinCount = 2 -> exact iconic hero + deeper companion pairing!)
  // All glide serenely inside the iconic lower-middle emerald wave pocket (v ~ 0.63..0.72), zero leaping!
  const pod = [
    // 0: Hero surface-skimming dolphin — body just behind glass face, dorsal fin slicing front surface with crisp white wake!
    {
      u: 0.57, baseV: 0.664, ampV: 0.011, speed: 0.040, sizeFactor: 0.178, alpha: 0.95,
      strokeFreq: 2.25, phase: 0.3, skimsSurface: true, trail: [], finSpray: [], finSpawnAcc: 0
    },
    // 1: Deeper submerged companion trailing slightly lower-left inside the translucent jade wave wall
    {
      u: 0.35, baseV: 0.708, ampV: 0.009, speed: 0.036, sizeFactor: 0.152, alpha: 0.56,
      strokeFreq: 2.05, phase: 2.3, skimsSurface: false, trail: [], finSpray: [], finSpawnAcc: 0
    },
    // 2: Optional 3rd dolphin surfing further along the emerald face (skims surface softly)
    {
      u: 0.86, baseV: 0.638, ampV: 0.012, speed: 0.039, sizeFactor: 0.160, alpha: 0.88,
      strokeFreq: 2.40, phase: 4.1, skimsSurface: true, trail: [], finSpray: [], finSpawnAcc: 0
    },
    // 3: Optional 4th distant deep-jade companion gliding behind
    {
      u: 0.19, baseV: 0.692, ampV: 0.009, speed: 0.033, sizeFactor: 0.135, alpha: 0.45,
      strokeFreq: 1.90, phase: 5.2, skimsSurface: false, trail: [], finSpray: [], finSpawnAcc: 0
    }
  ];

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

  /**
   * Draws ONLY the protruding upper dorsal fin tip cleanly onto `overCanvas` so the fin
   * visibly breaks out through the glassy emerald wave face right above the water-slice wake!
   */
  function drawProtrudingDorsalFin(ctx, cellIdx, x, y, sizePx, angle, alpha, flexY = 1.0) {
    if (!atlasReady || alpha <= 0.005) return;
    const cell = DOLPHIN_CELLS[cellIdx];
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(1.0, flexY);
    // Tight soft clip around ONLY the dorsal fin rising above the back!
    ctx.beginPath();
    ctx.ellipse(cell.finX * sizePx + sizePx * 0.015, cell.finY * sizePx + sizePx * 0.024, sizePx * 0.088, sizePx * 0.056, 0.14, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(atlasImg, cell.sx, cell.sy, cell.sw, cell.sh, -sizePx * 0.5, -sizePx * 0.5, sizePx, sizePx);
    ctx.restore();
  }

  function updateAndRender(simT, waveT, sampleIconSdf, opts = {}) {
    const showDolphins = opts.showDolphins ?? 1;
    const dolphinCount = clamp(Math.round(opts.dolphinCount ?? 2), 1, 4);
    const sprayAmp     = clamp(opts.spray ?? 0.85, 0, 1.5);
    const flow         = Math.max(0, opts.flow ?? 1.0);
    const adaptive     = opts.adaptive ?? 1;

    const dt = clamp(simT - lastSimT, 0, 0.06);
    lastSimT = simT;
    const fDt = dt * flow;

    const minDim = Math.min(underCanvas.width, underCanvas.height);

    uCtx.clearRect(0, 0, underCanvas.width, underCanvas.height);
    oCtx.clearRect(0, 0, overCanvas.width, overCanvas.height);

    // =========================================================================
    // 1. CONTINUOUS WINDSWEPT OFFSHORE SPINDRIFT MIST & CREST DROPLETS (overCanvas)
    // =========================================================================
    if (sprayAmp > 0.01) {
      for (let i = 0; i < mistPuffs.length; i++) {
        const m = mistPuffs[i];
        m.age += fDt / m.life;
        if (m.age >= 1.0) {
          m.age -= 1.0;
          const seed = simT * 7.3 + i * 29.1;
          m.u = 0.04 + Math.pow(rand(seed), 1.35) * 0.48;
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
        oCtx.rotate(-0.48 + (m.rot - Math.PI) * 0.06);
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

    // =========================================================================
    // 2. DOLPHIN POD GLIDING IN THE EMERALD WAVE POCKET + DORSAL-FIN SURFACE SLICE!
    // =========================================================================
    if (showDolphins >= 0.5 && atlasReady) {
      const activeIndices = [];
      for (let i = 0; i < dolphinCount; i++) activeIndices.push(i);
      activeIndices.sort((a, b) => pod[a].alpha - pod[b].alpha);

      for (const idx of activeIndices) {
        const d = pod[idx];
        d.u += d.speed * fDt;
        if (d.u > 1.12) {
          d.u = 0.06 - rand(simT * 13.7 + idx * 7.3) * 0.06;
          d.trail.length = 0;
          d.finSpray.length = 0;
        }

        // Calm horizontal surf glide locked smoothly in the iconic lower-middle emerald barrel pocket
        const swimWave = Math.sin(waveT * 0.78 + d.phase);
        const swimDeriv = Math.cos(waveT * 0.78 + d.phase) * 0.78 * d.ampV;
        let v = d.baseV + swimWave * d.ampV;

        // Gentle adaptive icon avoidance: shift vertically a tiny bit only if directly under an icon
        if (adaptive >= 0.5 && sampleIconSdf) {
          const posProbe = plateToCanvasXY(d.u, v);
          const cssX = posProbe.x / Math.max(0.01, scale);
          const cssY = posProbe.y / Math.max(0.01, scale);
          const sHere = sampleIconSdf(cssX, cssY);
          if (sHere < 20) {
            const sUp = sampleIconSdf(cssX, cssY - 26);
            const sDn = sampleIconSdf(cssX, cssY + 26);
            v += (sUp > sDn ? -1 : 1) * sstep(20, -22, sHere) * 0.026;
          }
        }

        const crestV = evalWaveCrestV(clamp(d.u, 0.05, 0.98));
        v = clamp(v, crestV + 0.16, 0.732);

        const pt = plateToCanvasXY(d.u, v);
        const sz = minDim * d.sizeFactor;

        // Subtle submerged tail micro-bubble stream
        if (fDt > 0.001) {
          d.trail.push({ u: d.u - 0.028 * (d.sizeFactor / 0.178), v: v + 0.003, age: 0 });
          if (d.trail.length > 10) d.trail.shift();
        }
        for (let k = d.trail.length - 1; k >= 0; k--) {
          d.trail[k].age += fDt;
          d.trail[k].v -= 0.006 * fDt;
          if (d.trail[k].age > 1.05) d.trail.splice(k, 1);
        }
        for (let k = 0; k < d.trail.length; k++) {
          const tr = d.trail[k];
          const lifeFrac = 1.0 - tr.age / 1.05;
          const tp = plateToCanvasXY(tr.u, tr.v);
          const br = (1.1 + lifeFrac * 1.9) * scale;
          uCtx.fillStyle = `rgba(182, 246, 238, ${(lifeFrac * lifeFrac * 0.28 * d.alpha).toFixed(3)})`;
          uCtx.beginPath();
          uCtx.arc(tp.x, tp.y, br, 0, Math.PI * 2);
          uCtx.fill();
        }

        // Crisp Studio Ghibli swim-stroke cross-blend between Cell 0 (tail up) & Cell 1 (tail down)
        const strokeOsc = 0.5 + 0.5 * Math.sin(waveT * d.strokeFreq + d.phase);
        const blend = sstep(0.30, 0.70, strokeOsc);
        const pitch = clamp(Math.atan2(swimDeriv * 0.45, d.speed) * 0.42, -0.14, 0.14);
        const flexY = 1.0 + Math.cos(waveT * d.strokeFreq + d.phase) * 0.020;

        // Smooth entrance from dark left barrel cave & exit at right edge
        const edgeFade = sstep(0.10, 0.23, d.u) * sstep(1.10, 0.97, d.u);
        const alphaNow = d.alpha * edgeFade;

        // Draw submerged body onto underCanvas (gets emerald water refraction & translucent glazing!)
        if (blend < 0.99) {
          drawDolphinCell(uCtx, 0, pt.x, pt.y, sz, pitch, alphaNow * (1.0 - blend), flexY);
        }
        if (blend > 0.01) {
          drawDolphinCell(uCtx, 1, pt.x, pt.y, sz, pitch, alphaNow * blend, flexY);
        }

        // ---- DORSAL FIN SLICING THE FRONT WAVE SURFACE + ROOSTER-TAIL SPRAY WAKE! ----
        // Exact real-world detail: the hero dolphin's dorsal fin cuts right through the front
        // emerald wave face, throwing a crisp white gouache water-spray trail & fine droplets
        // backward & slightly upward right off the dorsal fin tip!
        if (d.skimsSurface && edgeFade > 0.02) {
          const finNormX = lerp(DOLPHIN_CELLS[0].finX, DOLPHIN_CELLS[1].finX, blend);
          const finNormY = lerp(DOLPHIN_CELLS[0].finY, DOLPHIN_CELLS[1].finY, blend) * flexY;
          const cosP = Math.cos(pitch);
          const sinP = Math.sin(pitch);
          const finX = pt.x + (finNormX * cosP - finNormY * sinP) * sz;
          const finY = pt.y + (finNormX * sinP + finNormY * cosP) * sz;

          // 1. Render crisp protruding dorsal fin tip ABOVE the emerald water glaze so it genuinely cuts the wave surface!
          if (blend < 0.99) {
            drawProtrudingDorsalFin(oCtx, 0, pt.x, pt.y, sz, pitch, alphaNow * (1.0 - blend) * 0.92, flexY);
          }
          if (blend > 0.01) {
            drawProtrudingDorsalFin(oCtx, 1, pt.x, pt.y, sz, pitch, alphaNow * blend * 0.92, flexY);
          }

          // 2. Spawn lively fine white gouache water droplets & foam wisps directly from the dorsal fin tip!
          d.finSpawnAcc += fDt * 24.0;
          let spawnSafety = 0;
          while (d.finSpawnAcc >= 1.0 && spawnSafety < 4) {
            d.finSpawnAcc -= 1.0;
            spawnSafety++;
            const sd = simT * 31.7 + idx * 17.3 + spawnSafety * 5.9;
            const alongFin = rand(sd); // 0 = exact dorsal fin tip, 1 = trailing fin base
            d.finSpray.push({
              x: finX - alongFin * sz * 0.018 + (rand(sd + 1.3) - 0.5) * 2.0 * scale,
              y: finY + alongFin * sz * 0.036 + (rand(sd + 2.7) - 0.5) * 1.8 * scale,
              // Spray peels backward (left) & gently upward along the rising wave face!
              vx: -(26.0 + rand(sd + 4.1) * 34.0) * scale,
              vy: -(10.0 + rand(sd + 6.7) * 22.0) * scale + alongFin * 14.0 * scale,
              age: 0,
              life: 0.34 + rand(sd + 8.3) * 0.34,
              r: (1.0 + rand(sd + 9.9) * 2.0) * scale,
              isWisp: alongFin < 0.45 && rand(sd + 11.1) > 0.42
            });
          }

          // 3. Crisp narrow white gouache slice ribbon right along the dorsal fin's trailing cutting edge
          oCtx.save();
          oCtx.translate(finX, finY);
          oCtx.rotate(pitch - 0.16);
          const ribGrad = oCtx.createLinearGradient(2 * scale, 0, -sz * 0.16, -sz * 0.02);
          ribGrad.addColorStop(0.0, `rgba(252, 255, 255, ${(0.88 * edgeFade).toFixed(3)})`);
          ribGrad.addColorStop(0.35, `rgba(222, 250, 248, ${(0.62 * edgeFade).toFixed(3)})`);
          ribGrad.addColorStop(1.0, 'rgba(195, 244, 242, 0)');
          oCtx.strokeStyle = ribGrad;
          oCtx.lineWidth = Math.max(1.4, 2.6 * scale);
          oCtx.lineCap = 'round';
          oCtx.beginPath();
          oCtx.moveTo(1.5 * scale, 1.0 * scale);
          oCtx.quadraticCurveTo(-sz * 0.065, -sz * 0.022, -sz * 0.155, -sz * 0.012);
          oCtx.stroke();
          oCtx.restore();

          // 4. Update & draw sparkling white dorsal-fin spray wisps & droplets over the trailing fin edge!
          for (let k = d.finSpray.length - 1; k >= 0; k--) {
            const p = d.finSpray[k];
            p.age += fDt;
            if (p.age >= p.life) {
              d.finSpray.splice(k, 1);
              continue;
            }
            p.x += p.vx * fDt;
            p.y += p.vy * fDt;
            p.vx *= Math.pow(0.28, fDt); // air/surface drag slows spray swiftly behind the fin
            p.vy += 26.0 * scale * fDt;  // delicate downward curve after peeling up off the tip
            const lf = 1.0 - p.age / p.life;
            const a = lf * lf * 0.86 * edgeFade;

            if (p.isWisp) {
              oCtx.save();
              oCtx.translate(p.x, p.y);
              oCtx.rotate(-0.24);
              oCtx.fillStyle = `rgba(244, 253, 255, ${(a * 0.72).toFixed(3)})`;
              oCtx.beginPath();
              oCtx.ellipse(0, 0, p.r * (2.2 + (1 - lf) * 1.4), p.r * 0.85, 0, 0, Math.PI * 2);
              oCtx.fill();
              oCtx.restore();
            } else {
              oCtx.fillStyle = `rgba(250, 254, 255, ${a.toFixed(3)})`;
              oCtx.beginPath();
              oCtx.arc(p.x, p.y, p.r * (0.55 + 0.45 * lf), 0, Math.PI * 2);
              oCtx.fill();
            }
          }
        }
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
