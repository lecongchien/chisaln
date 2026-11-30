/**
 * Summer Surf Cove Scene Controller — "Bờ Biển Cạn & Vỏ Ốc" (2m Real-World Shallow Beach)
 * Orchestrates our Tier-2 GPU Coastal Fluid Engine (`surf-fluid.js`):
 *   - 2D Saint-Venant Shallow Water PDE (Virtual Pipe Model) on `RGBA16F` Ping-Pong FBOs
 *   - 5-Component Empirical TMA/JONSWAP Directional Swell Wavemaker & Radiation Sponge
 *   - Velocity-Advected Foam PDE + Stationary 2-Stage Porous Wet-Sand Memory FBO
 *   - Real Snell's Law + Hardware Jacobian (`dFdx/dFdy`) RGB Caustics + Beer-Lambert Optics
 *   - Physically scaled 2m seashells, pebbles, coral starfish & juvenile sea turtle
 *   - Adaptive desktop icon lagoon bathymetry + Day / Sunset / Bioluminescent Night moods
 */
import {
  AdaptiveField,
  FIELD_STEP,
  startShaderProgram,
  pollShaderProgram,
  createFieldTexture,
  uploadFieldTexture,
  createSeamlessNoiseTexture,
  computeRenderDpr,
  createPerfGovernor
} from '../../core/field-engine.js';
import { createHostBridge } from '../../core/host-bridge.js';
import { resolveMoonConfig, createMoonSurfaceLoader } from '../../core/moon-phase.js';
import { SURF_FS } from './surf-shader.js';
import { createSurfFluidSim } from './surf-fluid.js';
import { createSurfActorsController } from './surf-actors.js';

const DEFAULTS = {
  adaptive: 1,
  sigma: 78,
  warp: 34,
  timeMode: 0,       // 0 = Tropical Day, 1 = Golden Sunset, 2 = Bioluminescent Night, 3 = Auto by clock
  waveAmp: 0.85,
  flow: 1.0,
  biolum: 0.80,
  showShells: 1,
  showTurtles: 1,
  showBeachDecor: 1
};
const P = { ...DEFAULTS };

const sstep = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

const sminCpu = (a, b, k) => {
  const h = Math.min(Math.max(0.5 + 0.5 * (b - a) / k, 0), 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
};

const qs = new URLSearchParams(location.search);
const isPreview = qs.get('preview') === '1';
const initTimeParam = qs.get('time');
if (initTimeParam !== null && Number.isFinite(Number(initTimeParam))) {
  P.timeMode = Number(initTimeParam);
}

const glCanvas = document.getElementById('gl');
const demoContainer = document.getElementById('demo-icons');

const gl = glCanvas.getContext('webgl2', {
  antialias: false,
  alpha: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: false,
  powerPreference: 'default'
});

if (!gl) {
  document.getElementById('nogl').style.display = 'grid';
  window.__screamReportError?.('WebGL2 unavailable');
  throw new Error('WebGL2 unavailable');
}

gl.getExtension('OES_texture_half_float_linear');

function bindSurfUniforms(program) {
  return {
    uFA: gl.getUniformLocation(program, 'uFA'),
    uFB: gl.getUniformLocation(program, 'uFB'),
    uNoise: gl.getUniformLocation(program, 'uNoise'),
    uSeaTex: gl.getUniformLocation(program, 'uSeaTex'),
    uSandTex: gl.getUniformLocation(program, 'uSandTex'),
    uUnderTex: gl.getUniformLocation(program, 'uUnderTex'),
    uSurfaceTex: gl.getUniformLocation(program, 'uSurfaceTex'),
    uMoonTex: gl.getUniformLocation(program, 'uMoonTex'),
    uWaterTex: gl.getUniformLocation(program, 'uWaterTex'),
    uFoamTex: gl.getUniformLocation(program, 'uFoamTex'),
    uBathyTex: gl.getUniformLocation(program, 'uBathyTex'),
    uRes: gl.getUniformLocation(program, 'uRes'),
    uSimRes: gl.getUniformLocation(program, 'uSimRes'),
    uGrid: gl.getUniformLocation(program, 'uGrid'),
    uStep: gl.getUniformLocation(program, 'uStep'),
    uDpr: gl.getUniformLocation(program, 'uDpr'),
    uMix: gl.getUniformLocation(program, 'uMix'),
    uTime: gl.getUniformLocation(program, 'uTime'),
    uWaveTime: gl.getUniformLocation(program, 'uWaveTime'),
    uAdaptive: gl.getUniformLocation(program, 'uAdaptive'),
    uEdge: gl.getUniformLocation(program, 'uEdge'),
    uWaveAmp: gl.getUniformLocation(program, 'uWaveAmp'),
    uBiolum: gl.getUniformLocation(program, 'uBiolum'),
    uSeed: gl.getUniformLocation(program, 'uSeed'),
    uSunset: gl.getUniformLocation(program, 'uSunset'),
    uNight: gl.getUniformLocation(program, 'uNight'),
    uMoonPhase: gl.getUniformLocation(program, 'uMoonPhase'),
    uUseFluid: gl.getUniformLocation(program, 'uUseFluid'),
    uMoonPos: gl.getUniformLocation(program, 'uMoonPos')
  };
}

function createPaintTexture(glCtx, url, fallbackRgba, repeat, onLoad) {
  const tex = glCtx.createTexture();
  glCtx.bindTexture(glCtx.TEXTURE_2D, tex);
  const wrap = repeat ? glCtx.REPEAT : glCtx.CLAMP_TO_EDGE;
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_WRAP_S, wrap);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_WRAP_T, wrap);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_MIN_FILTER, glCtx.LINEAR);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_MAG_FILTER, glCtx.LINEAR);
  glCtx.texImage2D(
    glCtx.TEXTURE_2D, 0, glCtx.RGBA, 1, 1, 0,
    glCtx.RGBA, glCtx.UNSIGNED_BYTE, new Uint8Array(fallbackRgba)
  );

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    glCtx.bindTexture(glCtx.TEXTURE_2D, tex);
    glCtx.pixelStorei(glCtx.UNPACK_FLIP_Y_WEBGL, false);
    glCtx.pixelStorei(glCtx.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    glCtx.texImage2D(glCtx.TEXTURE_2D, 0, glCtx.RGBA, glCtx.RGBA, glCtx.UNSIGNED_BYTE, img);
    glCtx.generateMipmap(glCtx.TEXTURE_2D);
    glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_MIN_FILTER, glCtx.LINEAR_MIPMAP_LINEAR);
    onLoad?.();
  };
  img.onerror = () => {
    console.warn('[surf] paint texture failed to load:', url);
  };
  img.src = url;
  return tex;
}

const progJob = startShaderProgram(gl, SURF_FS);
let prog = null;
let U = null;
let readyNotified = false;

const fluidSim = createSurfFluidSim(gl);

function ensureProgramReady(forceSync = false) {
  if (!prog) {
    const linked = pollShaderProgram(gl, progJob, forceSync);
    if (!linked) return false;
    prog = linked;
    U = bindSurfUniforms(prog);
  }
  if (fluidSim.supported && !fluidSim.ensureCompiled(forceSync)) {
    return false;
  }
  return true;
}

const field = new AdaptiveField(FIELD_STEP);
const noiseTex = createSeamlessNoiseTexture(gl, 256);
let texA = null, texB = null;
let sdfA = null, sdfB = null;
let activeIcons = [];

let mixStart = 0, mixDuration = 540, curMix = 1.0;
let bathyDirty = true;
let W = 1, H = 1, dpr = 1;
let paused = false, needsInitialSettle = true;
const SCENE_SEED = 73.4;

let simTime = 0, waveTime = 0, lastRaf = 0, lastDraw = 0;
let sunsetMix = 0, nightMix = 0, moodInitialized = false;
let moonCfg = { mode: 'full', date: '2000-08-15' };
let moonPhase = 0.5;
const moonAnchor = { x: 260, y: 170, r: 48 };

const actors = createSurfActorsController(gl, () => {
  bathyDirty = true;
  if (paused) renderFrame(simTime, 0, true);
});
const moonSurface = createMoonSurfaceLoader(gl, () => {
  if (paused) renderFrame(simTime, 0, false);
});

const onPaintReady = () => {
  if (paused) renderFrame(simTime, 0, false);
};
const seaTex  = createPaintTexture(gl, 'assets/surf-sea-tex.webp?v=surf1',  [18, 86, 158, 255],  true, onPaintReady);
const sandTex = createPaintTexture(gl, 'assets/surf-sand-tex.webp?v=surf1', [244, 232, 198, 255], true, onPaintReady);

function evalNaturalBaySdfCpu(px, py) {
  const ux = px / Math.max(1, W);
  const uy = py / Math.max(1, H);
  const coveCurve = Math.sin(ux * 3.2 + 0.50) * 0.055 + Math.cos(ux * 5.8 - 1.10) * 0.018;
  const shoreY = 0.84 - ux * 0.36 + coveCurve;
  return (uy - shoreY) * H;
}

function sampleShoreCpu(px, py) {
  const bay = evalNaturalBaySdfCpu(px, py);
  if (P.adaptive < 0.5 || !sdfB) return bay;
  const iconSdf = field.sample(sdfB, px, py);
  return sminCpu(iconSdf, bay, 48.0);
}

function sampleShoreGradCpu(px, py) {
  const e = 8.0;
  const gx = sampleShoreCpu(px + e, py) - sampleShoreCpu(px - e, py);
  const gy = sampleShoreCpu(px, py + e) - sampleShoreCpu(px, py - e);
  const len = Math.hypot(gx, gy) || 1;
  return { x: gx / len, y: gy / len };
}

function relocateMoonSpot() {
  const r = Math.round(Math.max(36, Math.min(62, Math.min(W, H) * 0.068)));
  moonAnchor.r = r;

  const padX = Math.max(92, r * 2.0);
  const padY = Math.max(76, r * 1.8);
  const cols = 12, rows = 8;
  let best = { x: Math.round(W * 0.28), y: Math.round(H * 0.24), score: -1e9 };

  for (let row = 0; row <= rows; row++) {
    const py = padY + (row / rows) * Math.max(40, H * 0.62 - padY);
    for (let col = 0; col <= cols; col++) {
      const px = padX + (col / cols) * Math.max(40, W - padX * 2);
      const s = sampleShoreCpu(px, py);
      if (s > -58) continue;
      const deepScore = Math.min(-s, 260) * 1.35;
      const upperBias = (1.0 - py / Math.max(1, H)) * 65.0;
      const score = deepScore + upperBias;
      if (score > best.score) best = { x: px, y: py, score };
    }
  }
  moonAnchor.x = Math.round(best.x);
  moonAnchor.y = Math.round(best.y);
}

const perf = createPerfGovernor({
  isPreview,
  onQualityChange() {
    dpr = computeRenderDpr(W, H, isPreview, perf.qualityScale);
    glCanvas.width = Math.max(1, Math.round(W * dpr));
    glCanvas.height = Math.max(1, Math.round(H * dpr));
    actors.resize(W, H, dpr);
  }
});

function allocResources() {
  W = Math.max(1, window.innerWidth);
  H = Math.max(1, window.innerHeight);
  dpr = computeRenderDpr(W, H, isPreview, perf.qualityScale);

  glCanvas.width = Math.max(1, Math.round(W * dpr));
  glCanvas.height = Math.max(1, Math.round(H * dpr));

  field.resize(W, H);
  if (texA) gl.deleteTexture(texA);
  if (texB) gl.deleteTexture(texB);
  texA = createFieldTexture(gl, field.gw, field.gh);
  texB = createFieldTexture(gl, field.gw, field.gh);

  const rects = P.adaptive >= 0.5 ? activeIcons : [];
  const initSdf = field.compute(rects, P.sigma, P.warp, 0.36);
  sdfA = initSdf;
  sdfB = initSdf;
  uploadFieldTexture(gl, texA, field, sdfA);
  uploadFieldTexture(gl, texB, field, sdfB);
  curMix = 1.0;

  actors.resize(W, H, dpr);
  actors.layout(sampleShoreCpu, sampleShoreGradCpu);
  fluidSim.resize(W, H, isPreview);
  bathyDirty = true;
  relocateMoonSpot();
}

function commitField(animate = true) {
  if (!texA || !texB) return;
  const rects = P.adaptive >= 0.5 ? activeIcons : [];
  const nextSdf = field.compute(rects, P.sigma, P.warp, 0.36);
  if (!animate || !sdfB) {
    sdfA = nextSdf;
    sdfB = nextSdf;
    uploadFieldTexture(gl, texA, field, sdfA);
    uploadFieldTexture(gl, texB, field, sdfB);
    curMix = 1.0;
  } else {
    if (curMix < 0.99 && sdfA) {
      const blended = new Float32Array(sdfB.length);
      const m = curMix, im = 1 - m;
      for (let i = 0; i < blended.length; i++) blended[i] = sdfA[i] * im + sdfB[i] * m;
      sdfA = blended;
    } else {
      sdfA = sdfB;
    }
    sdfB = nextSdf;
    uploadFieldTexture(gl, texA, field, sdfA);
    uploadFieldTexture(gl, texB, field, sdfB);
    curMix = 0.0;
    mixStart = performance.now();
  }
  actors.layout(sampleShoreCpu, sampleShoreGradCpu);
  bathyDirty = true;
  relocateMoonSpot();
  if (paused) renderFrame(simTime, 0, true);
}

function computeTargetMood() {
  const mode = Math.round(P.timeMode || 0);
  if (mode === 0) return { sunset: 0.0, night: 0.0 };
  if (mode === 1) return { sunset: 1.0, night: 0.0 };
  if (mode === 2) return { sunset: 0.0, night: 1.0 };

  const now = new Date();
  const hr = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  if (hr >= 19.25 || hr < 5.25) return { sunset: 0.0, night: 1.0 };
  if (hr >= 6.5 && hr < 16.75) return { sunset: 0.0, night: 0.0 };
  if (hr >= 16.75 && hr < 18.0) return { sunset: sstep(16.75, 18.0, hr), night: 0.0 };
  if (hr >= 18.0 && hr < 19.25) {
    const k = sstep(18.0, 19.25, hr);
    return { sunset: 1.0 - k, night: k };
  }
  const k = sstep(5.25, 6.5, hr);
  return { sunset: Math.sin(k * Math.PI) * 0.72, night: 1.0 - k };
}

function buildBathyParams(forceSync) {
  return {
    texA,
    texB,
    noiseTex,
    surfaceTex: actors.surfaceTexture,
    viewW: W,
    viewH: H,
    gridW: field.gw,
    gridH: field.gh,
    step: field.step,
    mix: curMix,
    adaptive: P.adaptive,
    edge: P.warp,
    seed: SCENE_SEED,
    waveTime,
    waveAmp: P.waveAmp,
    isPreview,
    forceSync
  };
}

function renderFrame(t, stepDt = 0, upload2d = true, forceSync = false) {
  if (!ensureProgramReady(forceSync)) return false;

  if (upload2d) {
    actors.updateAndRender(t, waveTime, sampleShoreCpu, sampleShoreGradCpu, {
      showShells: P.showShells,
      showTurtles: P.showTurtles,
      showBeachDecor: P.showBeachDecor,
      flow: P.flow
    });
  }

  // Step real-time GPU Shallow Water PDE + Advected Foam + 2-Stage Wet-Sand Memory FBOs
  let useFluid = 0.0;
  if (fluidSim.supported) {
    const bParams = buildBathyParams(forceSync);
    if (!fluidSim.ready) {
      fluidSim.ensureInitialized(bParams);
      bathyDirty = false;
    } else if (bathyDirty || curMix < 0.999) {
      fluidSim.updateBathymetry(bParams);
      if (curMix >= 0.999) bathyDirty = false;
    }

    if (fluidSim.ready) {
      if (stepDt > 0) {
        fluidSim.step(stepDt, P.flow, waveTime, P.waveAmp, W, H, noiseTex, forceSync);
      }
      useFluid = 1.0;
    }
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, glCanvas.width, glCanvas.height);
  gl.disable(gl.BLEND);
  gl.useProgram(prog);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texA);
  gl.uniform1i(U.uFA, 0);

  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, texB);
  gl.uniform1i(U.uFB, 1);

  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, noiseTex);
  gl.uniform1i(U.uNoise, 2);

  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, seaTex);
  gl.uniform1i(U.uSeaTex, 3);

  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, sandTex);
  gl.uniform1i(U.uSandTex, 4);

  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, actors.underTexture);
  gl.uniform1i(U.uUnderTex, 5);

  gl.activeTexture(gl.TEXTURE6);
  gl.bindTexture(gl.TEXTURE_2D, actors.surfaceTexture);
  gl.uniform1i(U.uSurfaceTex, 6);

  gl.activeTexture(gl.TEXTURE7);
  gl.bindTexture(gl.TEXTURE_2D, moonSurface.texture);
  gl.uniform1i(U.uMoonTex, 7);

  gl.activeTexture(gl.TEXTURE8);
  gl.bindTexture(gl.TEXTURE_2D, fluidSim.waterTexture || noiseTex);
  gl.uniform1i(U.uWaterTex, 8);

  gl.activeTexture(gl.TEXTURE9);
  gl.bindTexture(gl.TEXTURE_2D, fluidSim.foamTexture || noiseTex);
  gl.uniform1i(U.uFoamTex, 9);

  gl.activeTexture(gl.TEXTURE10);
  gl.bindTexture(gl.TEXTURE_2D, fluidSim.bathyTexture || noiseTex);
  gl.uniform1i(U.uBathyTex, 10);

  gl.uniform2f(U.uRes, glCanvas.width, glCanvas.height);
  gl.uniform2f(U.uSimRes, fluidSim.simW, fluidSim.simH);
  gl.uniform2f(U.uGrid, field.gw, field.gh);
  gl.uniform1f(U.uStep, field.step);
  gl.uniform1f(U.uDpr, dpr);
  gl.uniform1f(U.uMix, curMix);
  gl.uniform1f(U.uTime, t);
  gl.uniform1f(U.uWaveTime, waveTime);
  gl.uniform1f(U.uAdaptive, P.adaptive);
  gl.uniform1f(U.uEdge, P.warp);
  gl.uniform1f(U.uWaveAmp, P.waveAmp);
  gl.uniform1f(U.uBiolum, P.biolum);
  gl.uniform1f(U.uSeed, SCENE_SEED);
  gl.uniform1f(U.uSunset, sunsetMix);
  gl.uniform1f(U.uNight, nightMix);
  gl.uniform1f(U.uMoonPhase, moonPhase);
  gl.uniform1f(U.uUseFluid, useFluid);
  gl.uniform3f(U.uMoonPos, moonAnchor.x, moonAnchor.y, moonAnchor.r);

  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return true;
}

function tick(now) {
  requestAnimationFrame(tick);
  if ((perf.isHidden && readyNotified) || (paused && !needsInitialSettle)) {
    lastRaf = 0;
    perf.resetTiming();
    return;
  }
  if (!ensureProgramReady(false)) return;

  const targetMood = computeTargetMood();
  if (!moodInitialized) {
    sunsetMix = targetMood.sunset;
    nightMix = targetMood.night;
    moodInitialized = true;
  }
  const moodChanging = Math.abs(targetMood.sunset - sunsetMix) > 0.002
                    || Math.abs(targetMood.night - nightMix) > 0.002;
  const minInterval = isPreview ? 15 : perf.targetInterval;
  if (!needsInitialSettle && lastDraw && now - lastDraw < minInterval) return;

  const elapsedMs = lastRaf ? (now - lastRaf) : 16.7;
  const dt = lastRaf ? Math.min(0.05, elapsedMs / 1000) : 0.0167;
  lastRaf = now;
  lastDraw = now;
  perf.reportFrame(elapsedMs, now);
  simTime += dt;
  waveTime += dt * Math.max(0.0, P.flow);

  if (moodChanging) {
    const k = Math.min(1, dt * 3.0);
    sunsetMix += (targetMood.sunset - sunsetMix) * k;
    nightMix += (targetMood.night - nightMix) * k;
    if (Math.abs(targetMood.sunset - sunsetMix) < 0.002) sunsetMix = targetMood.sunset;
    if (Math.abs(targetMood.night - nightMix) < 0.002) nightMix = targetMood.night;
  }

  if (curMix < 1.0) {
    const rawT = Math.min(1, (now - mixStart) / mixDuration);
    curMix = 1 - Math.pow(1 - rawT, 3);
  }

  if (renderFrame(simTime, dt, true)) {
    if (!readyNotified) {
      readyNotified = true;
      bridge.notifyReady();
    }
    needsInitialSettle = false;
  }
}

const bridge = createHostBridge({
  onSettings(partial) {
    let fieldDirty = false;
    let decorDirty = false;
    for (const [k, v] of Object.entries(partial)) {
      if (!(k in P)) continue;
      const num = Number(v);
      if (!Number.isFinite(num) || P[k] === num) continue;
      P[k] = num;
      if (k === 'sigma' || k === 'warp' || k === 'adaptive') fieldDirty = true;
      if (k === 'showShells' || k === 'showBeachDecor') decorDirty = true;
      if (k === 'timeMode' && (!moodInitialized || paused)) {
        const m = computeTargetMood();
        sunsetMix = m.sunset;
        nightMix = m.night;
        moodInitialized = true;
      }
    }
    if (fieldDirty) commitField(false);
    else if (decorDirty) bathyDirty = true;
    if (paused) renderFrame(simTime, 0, true);
  },
  onReset() {
    Object.assign(P, DEFAULTS);
    commitField(true);
  },
  onIcons(mapped) {
    activeIcons = mapped;
    commitField(true);
    needsInitialSettle = true;
  },
  onPause(isPaused, iconsSeen) {
    paused = isPaused;
    if (paused && iconsSeen) {
      curMix = 1.0;
      needsInitialSettle = true;
    }
  },
  onMoon(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    moonCfg = cfg;
    moonPhase = resolveMoonConfig(moonCfg).phase;
    if (paused) renderFrame(simTime, 0, false);
  },
  getCanvases: () => ({ glCanvas, overlayCanvas: null }),
  renderNow: () => renderFrame(simTime, 0, true, true)
});

moonPhase = resolveMoonConfig(moonCfg).phase;
activeIcons = bridge.getIcons();
allocResources();
bridge.setupStandaloneDemoIcons(demoContainer);

window.addEventListener('resize', () => {
  activeIcons = bridge.getIcons();
  allocResources();
  renderFrame(simTime, 0, true);
});

glCanvas.addEventListener('webglcontextlost', (ev) => {
  ev.preventDefault();
  paused = true;
});
glCanvas.addEventListener('webglcontextrestored', () => {
  location.reload();
});

requestAnimationFrame(tick);
