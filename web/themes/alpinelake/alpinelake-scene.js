/**
 * Four-Season Ghibli Tree & Mirror Lake Scene Controller — "Cây Bốn Mùa & Hồ Gương"
 * Hand-painted Studio Ghibli / Kazuo Oga ancient lakeside tree transforming smoothly across
 * Spring (Sakura), Summer (Emerald), Autumn (Maple), and Winter (Snow):
 *   - Live Seasonal x Time-of-Day Sky (Day -> Alpenglow Sunset -> Starlit Night + 3D Moon)
 *   - Seamless hand-painted Ghibli clouds drifting calmly BEHIND watercolor distant hills
 *   - Delicate drifting mountain valley mist
 *   - True 3D ray-plane Fresnel alpine mirror lake reflecting sky, clouds, hills, Moon & swaying tree
 *   - Living seasonal falling petals, leaves, night fireflies & snow detaching directly from the tree
 *   - Adaptive desktop icon care (left side stays wide open & crisp for desktop icons!)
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
import { ALPINELAKE_FS } from './alpinelake-shader.js';
import { createAlpineLakeActorsController } from './alpinelake-actors.js';

const DEFAULTS = {
  adaptive: 1,
  sigma: 74,
  season: 0,         // 0 = Spring (Sakura), 1 = Summer (Lush), 2 = Autumn (Maple), 3 = Winter (Snow), 4 = Auto by month
  foliageFall: 0.85, // 0..1.5 density of falling petals / leaves / fireflies / snow from the tree
  timeMode: 0,       // 0 = Day, 1 = Alpenglow Sunset, 2 = Starlit Night, 3 = Auto by clock
  flow: 1.0,
  clouds: 0.78,
  mist: 0.42,
  ripple: 0.78
};
const P = { ...DEFAULTS };

const sstep = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

const qs = new URLSearchParams(location.search);
const isPreview = qs.get('preview') === '1';
const initTimeParam = qs.get('time');
if (initTimeParam !== null && Number.isFinite(Number(initTimeParam))) {
  P.timeMode = Number(initTimeParam);
}
const initSeasonParam = qs.get('season');
if (initSeasonParam !== null && Number.isFinite(Number(initSeasonParam))) {
  P.season = Number(initSeasonParam);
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

function bindUniforms(program) {
  return {
    uFA: gl.getUniformLocation(program, 'uFA'),
    uFB: gl.getUniformLocation(program, 'uFB'),
    uNoise: gl.getUniformLocation(program, 'uNoise'),
    uMtnTex: gl.getUniformLocation(program, 'uMtnTex'),
    uCloudsTex: gl.getUniformLocation(program, 'uCloudsTex'),
    uTreeTexA: gl.getUniformLocation(program, 'uTreeTexA'),
    uTreeTexB: gl.getUniformLocation(program, 'uTreeTexB'),
    uTreeBareTex: gl.getUniformLocation(program, 'uTreeBareTex'),
    uTreeRigTex: gl.getUniformLocation(program, 'uTreeRigTex'),
    uActorsTex: gl.getUniformLocation(program, 'uActorsTex'),
    uMoonTex: gl.getUniformLocation(program, 'uMoonTex'),
    uRes: gl.getUniformLocation(program, 'uRes'),
    uGrid: gl.getUniformLocation(program, 'uGrid'),
    uStep: gl.getUniformLocation(program, 'uStep'),
    uDpr: gl.getUniformLocation(program, 'uDpr'),
    uMix: gl.getUniformLocation(program, 'uMix'),
    uTime: gl.getUniformLocation(program, 'uTime'),
    uFlowTime: gl.getUniformLocation(program, 'uFlowTime'),
    uAdaptive: gl.getUniformLocation(program, 'uAdaptive'),
    uClouds: gl.getUniformLocation(program, 'uClouds'),
    uMist: gl.getUniformLocation(program, 'uMist'),
    uRipple: gl.getUniformLocation(program, 'uRipple'),
    uSeed: gl.getUniformLocation(program, 'uSeed'),
    uSunset: gl.getUniformLocation(program, 'uSunset'),
    uNight: gl.getUniformLocation(program, 'uNight'),
    uSeasonW: gl.getUniformLocation(program, 'uSeasonW'),
    uTreeBlend: gl.getUniformLocation(program, 'uTreeBlend'),
    uCanopyFull: gl.getUniformLocation(program, 'uCanopyFull'),
    uMoonPhase: gl.getUniformLocation(program, 'uMoonPhase'),
    uMoonPos: gl.getUniformLocation(program, 'uMoonPos')
  };
}

function createArtTexture(glCtx, url, repeatX, fallbackRgba, onLoad) {
  const tex = glCtx.createTexture();
  glCtx.bindTexture(glCtx.TEXTURE_2D, tex);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_WRAP_S, repeatX ? glCtx.REPEAT : glCtx.CLAMP_TO_EDGE);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_WRAP_T, glCtx.CLAMP_TO_EDGE);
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
  img.onerror = () => console.warn('[alpinelake] texture failed to load:', url);
  img.src = url;
  return tex;
}

const progJob = startShaderProgram(gl, ALPINELAKE_FS);
let prog = null;
let U = null;
let readyNotified = false;

function ensureProgramReady(forceSync = false) {
  if (prog) return true;
  const linked = pollShaderProgram(gl, progJob, forceSync);
  if (!linked) return false;
  prog = linked;
  U = bindUniforms(prog);
  return true;
}

const field = new AdaptiveField(FIELD_STEP);
const noiseTex = createSeamlessNoiseTexture(gl, 256);
let texA = null, texB = null;
let sdfA = null, sdfB = null;
let activeIcons = [];

let mixStart = 0, mixDuration = 540, curMix = 1.0;
let W = 1, H = 1, dpr = 1;
let paused = false, needsInitialSettle = true;
const SCENE_SEED = 42.7;

let simTime = 0, flowTime = 0, lastRaf = 0, lastDraw = 0;
let sunsetMix = 0, nightMix = 0, moodInitialized = false;

// Smooth four-season cross-dissolve state: [Spring, Summer, Autumn, Winter]
let seasonWeights = [1, 0, 0, 0];
let seasonInitialized = false;

let moonCfg = { mode: 'full', date: '2000-08-15' };
let moonPhase = 0.5;
// Position Moon in the open left-center Ghibli sky so it shines cleanly beside the overarching tree!
const moonAnchor = { u: 0.28, v: 0.20, r: 42 };

const actors = createAlpineLakeActorsController(gl, () => {
  if (paused) renderFrame(simTime, true);
});
const moonSurface = createMoonSurfaceLoader(gl, () => {
  if (paused) renderFrame(simTime, false);
});
const onArtReady = () => {
  if (paused) renderFrame(simTime, false);
};

const mtnTex      = createArtTexture(gl, 'assets/alpinelake-mountains.webp?v=al3', false, [0, 0, 0, 0], onArtReady);
const cloudsTex   = createArtTexture(gl, 'assets/seatrain-clouds.webp',            true,  [0, 0, 0, 0], onArtReady);
const treeBareTex = createArtTexture(gl, 'assets/alpinelake-tree-bare.webp?v=al5', false, [0, 0, 0, 0], onArtReady);
const treeRigTex  = createArtTexture(gl, 'assets/alpinelake-tree-rig.webp?v=al5',  false, [0, 0, 0, 0], onArtReady);
const treeTex    = [
  createArtTexture(gl, 'assets/alpinelake-tree-spring.webp?v=al3', false, [0, 0, 0, 0], onArtReady),
  createArtTexture(gl, 'assets/alpinelake-tree-summer.webp?v=al3', false, [0, 0, 0, 0], onArtReady),
  createArtTexture(gl, 'assets/alpinelake-tree-autumn.webp?v=al3', false, [0, 0, 0, 0], onArtReady),
  createArtTexture(gl, 'assets/alpinelake-tree-winter.webp?v=al3', false, [0, 0, 0, 0], onArtReady)
];

function resolveTargetSeasonIndex() {
  const mode = Math.round(P.season || 0);
  if (mode >= 0 && mode <= 3) return mode;
  // Auto meteorological season from current calendar month (0=Jan .. 11=Dec)
  const m = new Date().getMonth();
  if (m >= 2 && m <= 4) return 0;   // Mar-May: Spring (Sakura)
  if (m >= 5 && m <= 7) return 1;   // Jun-Aug: Summer (Lush)
  if (m >= 8 && m <= 10) return 2;  // Sep-Nov: Autumn (Maple)
  return 3;                         // Dec-Feb: Winter (Snow)
}

function getDominantTreePair() {
  // Pick the top 2 active seasonal weights to bind to uTreeTexA & uTreeTexB for smooth morphing
  let idxA = 0, wA = -1;
  let idxB = 1, wB = -1;
  for (let i = 0; i < 4; i++) {
    const w = seasonWeights[i];
    if (w > wA) {
      wB = wA; idxB = idxA;
      wA = w;  idxA = i;
    } else if (w > wB) {
      wB = w;  idxB = i;
    }
  }
  const sum = wA + Math.max(0, wB);
  const blend = sum > 0.001 ? Math.max(0, wB) / sum : 0.0;
  return { idxA, idxB, blend };
}

function relocateMoonSpot() {
  const r = Math.round(Math.max(30, Math.min(54, Math.min(W, H) * 0.056)));
  moonAnchor.r = r;

  // Keep Moon in the open left-center sky (x = 14%..48%) clear of the arching right-side tree canopy & desktop icons!
  let best = { u: 0.30, v: 0.19, score: -1e9 };
  const cols = 8, rows = 4;
  for (let row = 0; row <= rows; row++) {
    const v = 0.12 + (row / rows) * 0.14;
    const py = v * H;
    for (let col = 0; col <= cols; col++) {
      const u = 0.14 + (col / cols) * 0.34;
      const px = u * W;
      const clear = (P.adaptive >= 0.5 && sdfB) ? Math.min(180, field.sample(sdfB, px, py)) : 180;
      const centerPref = (1.0 - Math.abs(u - 0.32) * 2.2) * 32;
      const score = clear * 1.4 + centerPref;
      if (score > best.score) best = { u, v, score };
    }
  }
  moonAnchor.u = best.u;
  moonAnchor.v = best.v;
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
  const initSdf = field.compute(rects, P.sigma, 18, 0.36);
  sdfA = initSdf;
  sdfB = initSdf;
  uploadFieldTexture(gl, texA, field, sdfA);
  uploadFieldTexture(gl, texB, field, sdfB);
  curMix = 1.0;

  actors.resize(W, H, dpr);
  relocateMoonSpot();
}

function commitField(animate = true) {
  if (!texA || !texB) return;
  const rects = P.adaptive >= 0.5 ? activeIcons : [];
  const nextSdf = field.compute(rects, P.sigma, 18, 0.36);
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
  relocateMoonSpot();
  if (paused) renderFrame(simTime, true);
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

function renderFrame(t, upload2d = true, forceSync = false) {
  if (!ensureProgramReady(forceSync)) return false;

  if (upload2d) {
    actors.updateAndRender(t, flowTime, {
      seasonWeights,
      foliageFall: P.foliageFall,
      flow: P.flow,
      sunset: sunsetMix,
      night: nightMix
    });
  }

  const pair = getDominantTreePair();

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
  gl.bindTexture(gl.TEXTURE_2D, mtnTex);
  gl.uniform1i(U.uMtnTex, 3);

  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, cloudsTex);
  gl.uniform1i(U.uCloudsTex, 4);

  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, treeTex[pair.idxA]);
  gl.uniform1i(U.uTreeTexA, 5);

  gl.activeTexture(gl.TEXTURE6);
  gl.bindTexture(gl.TEXTURE_2D, treeTex[pair.idxB]);
  gl.uniform1i(U.uTreeTexB, 6);

  gl.activeTexture(gl.TEXTURE7);
  gl.bindTexture(gl.TEXTURE_2D, treeBareTex);
  gl.uniform1i(U.uTreeBareTex, 7);

  gl.activeTexture(gl.TEXTURE8);
  gl.bindTexture(gl.TEXTURE_2D, treeRigTex);
  gl.uniform1i(U.uTreeRigTex, 8);

  gl.activeTexture(gl.TEXTURE9);
  gl.bindTexture(gl.TEXTURE_2D, actors.actorsTexture);
  gl.uniform1i(U.uActorsTex, 9);

  gl.activeTexture(gl.TEXTURE10);
  gl.bindTexture(gl.TEXTURE_2D, moonSurface.texture);
  gl.uniform1i(U.uMoonTex, 10);

  gl.uniform2f(U.uRes, glCanvas.width, glCanvas.height);
  gl.uniform2f(U.uGrid, field.gw, field.gh);
  gl.uniform1f(U.uStep, field.step);
  gl.uniform1f(U.uDpr, dpr);
  gl.uniform1f(U.uMix, curMix);
  gl.uniform1f(U.uTime, t);
  gl.uniform1f(U.uFlowTime, flowTime);
  gl.uniform1f(U.uAdaptive, P.adaptive);
  gl.uniform1f(U.uClouds, P.clouds);
  gl.uniform1f(U.uMist, P.mist);
  gl.uniform1f(U.uRipple, P.ripple);
  gl.uniform1f(U.uSeed, SCENE_SEED);
  gl.uniform1f(U.uSunset, sunsetMix);
  gl.uniform1f(U.uNight, nightMix);
  gl.uniform4f(U.uSeasonW, seasonWeights[0], seasonWeights[1], seasonWeights[2], seasonWeights[3]);
  gl.uniform1f(U.uTreeBlend, pair.blend);
  gl.uniform1f(U.uCanopyFull, actors.getCanopyFullness());
  gl.uniform1f(U.uMoonPhase, moonPhase);
  gl.uniform3f(U.uMoonPos, moonAnchor.u, moonAnchor.v, moonAnchor.r);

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

  const targetSeasonIdx = resolveTargetSeasonIndex();
  if (!seasonInitialized) {
    seasonWeights = [0, 0, 0, 0];
    seasonWeights[targetSeasonIdx] = 1;
    seasonInitialized = true;
  }

  const moodChanging = Math.abs(targetMood.sunset - sunsetMix) > 0.002
                    || Math.abs(targetMood.night - nightMix) > 0.002;
  const seasonChanging = Math.abs(1.0 - seasonWeights[targetSeasonIdx]) > 0.002;

  const minInterval = isPreview ? 15 : perf.targetInterval;
  if (!needsInitialSettle && lastDraw && now - lastDraw < minInterval) return;

  const elapsedMs = lastRaf ? (now - lastRaf) : 16.7;
  const dt = lastRaf ? Math.min(0.05, elapsedMs / 1000) : 0.0167;
  lastRaf = now;
  lastDraw = now;
  perf.reportFrame(elapsedMs, now);
  simTime += dt;
  flowTime += dt * Math.max(0.0, P.flow);

  if (moodChanging) {
    const k = Math.min(1, dt * 3.0);
    sunsetMix += (targetMood.sunset - sunsetMix) * k;
    nightMix += (targetMood.night - nightMix) * k;
    if (Math.abs(targetMood.sunset - sunsetMix) < 0.002) sunsetMix = targetMood.sunset;
    if (Math.abs(targetMood.night - nightMix) < 0.002) nightMix = targetMood.night;
  }

  if (seasonChanging) {
    const k = Math.min(1, dt * 2.6);
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const target = i === targetSeasonIdx ? 1.0 : 0.0;
      seasonWeights[i] += (target - seasonWeights[i]) * k;
      if (Math.abs(target - seasonWeights[i]) < 0.002) seasonWeights[i] = target;
      sum += seasonWeights[i];
    }
    if (sum > 0.001) {
      for (let i = 0; i < 4; i++) seasonWeights[i] /= sum;
    }
  }

  if (curMix < 1.0) {
    const rawT = Math.min(1, (now - mixStart) / mixDuration);
    curMix = 1 - Math.pow(1 - rawT, 3);
  }

  if (renderFrame(simTime, true)) {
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
    for (const [k, v] of Object.entries(partial)) {
      if (!(k in P)) continue;
      const num = Number(v);
      if (!Number.isFinite(num) || P[k] === num) continue;
      P[k] = num;
      if (k === 'sigma' || k === 'adaptive') fieldDirty = true;
      if (k === 'timeMode' && (!moodInitialized || paused)) {
        const m = computeTargetMood();
        sunsetMix = m.sunset;
        nightMix = m.night;
        moodInitialized = true;
      }
      if (k === 'season') {
        actors.resetCanopy();
        if (!seasonInitialized || paused) {
          const si = resolveTargetSeasonIndex();
          seasonWeights = [0, 0, 0, 0];
          seasonWeights[si] = 1;
          seasonInitialized = true;
        }
      }
    }
    if (fieldDirty) commitField(false);
    if (paused) renderFrame(simTime, true);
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
    if (paused) renderFrame(simTime, false);
  },
  getCanvases: () => ({ glCanvas, overlayCanvas: null }),
  renderNow: () => renderFrame(simTime, true, true)
});

moonPhase = resolveMoonConfig(moonCfg).phase;
activeIcons = bridge.getIcons();
allocResources();
bridge.setupStandaloneDemoIcons(demoContainer);

window.addEventListener('resize', () => {
  activeIcons = bridge.getIcons();
  allocResources();
  renderFrame(simTime, true);
});

glCanvas.addEventListener('webglcontextlost', (ev) => {
  ev.preventDefault();
  paused = true;
});
glCanvas.addEventListener('webglcontextrestored', () => {
  location.reload();
});

requestAnimationFrame(tick);
