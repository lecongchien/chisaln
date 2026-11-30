/**
 * Jade Wave & Dolphins Scene Controller — "Sóng Ngọc & Cá Heo"
 * Studio Ghibli / Ponyo hand-painted translucent jade barrel wave wallpaper:
 *   - Full-bleed 1920x1080 Kazuo Oga style ocean barrel painting brought alive with
 *     organic wave breathing, dual-phase upward glass-wall flow & backlit subsurface glow
 *   - Pod of 1-4 animated dolphins swimming inside the translucent emerald wave +
 *     occasional playful dolphin breaching out over the wave crest with gouache spray
 *   - Continuous offshore-wind spindrift mist plumes & sparkling sea droplets
 *   - Adaptive desktop icon contrast shield + Day / Shinkai Sunset / Moonlit Bioluminescent Night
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
import { JADEWAVE_FS } from './jadewave-shader.js';
import { createJadeWaveActorsController } from './jadewave-actors.js';

const DEFAULTS = {
  adaptive: 1,
  sigma: 74,
  timeMode: 0,       // 0 = Sunlit Jade Day, 1 = Shinkai Amber Sunset, 2 = Moonlit Biolum Night, 3 = Auto
  flow: 1.0,
  spray: 0.85,
  biolum: 0.85,
  showDolphins: 1,
  dolphinCount: 3,
  showBreach: 1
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
    uPlateTex: gl.getUniformLocation(program, 'uPlateTex'),
    uUnderTex: gl.getUniformLocation(program, 'uUnderTex'),
    uOverTex: gl.getUniformLocation(program, 'uOverTex'),
    uMoonTex: gl.getUniformLocation(program, 'uMoonTex'),
    uRes: gl.getUniformLocation(program, 'uRes'),
    uGrid: gl.getUniformLocation(program, 'uGrid'),
    uStep: gl.getUniformLocation(program, 'uStep'),
    uDpr: gl.getUniformLocation(program, 'uDpr'),
    uMix: gl.getUniformLocation(program, 'uMix'),
    uTime: gl.getUniformLocation(program, 'uTime'),
    uWaveTime: gl.getUniformLocation(program, 'uWaveTime'),
    uAdaptive: gl.getUniformLocation(program, 'uAdaptive'),
    uSpray: gl.getUniformLocation(program, 'uSpray'),
    uBiolum: gl.getUniformLocation(program, 'uBiolum'),
    uSeed: gl.getUniformLocation(program, 'uSeed'),
    uSunset: gl.getUniformLocation(program, 'uSunset'),
    uNight: gl.getUniformLocation(program, 'uNight'),
    uMoonPhase: gl.getUniformLocation(program, 'uMoonPhase'),
    uMoonPos: gl.getUniformLocation(program, 'uMoonPos')
  };
}

function createPlateTexture(glCtx, url, onLoad) {
  const tex = glCtx.createTexture();
  glCtx.bindTexture(glCtx.TEXTURE_2D, tex);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_WRAP_S, glCtx.CLAMP_TO_EDGE);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_WRAP_T, glCtx.CLAMP_TO_EDGE);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_MIN_FILTER, glCtx.LINEAR);
  glCtx.texParameteri(glCtx.TEXTURE_2D, glCtx.TEXTURE_MAG_FILTER, glCtx.LINEAR);
  glCtx.texImage2D(
    glCtx.TEXTURE_2D, 0, glCtx.RGBA, 1, 1, 0,
    glCtx.RGBA, glCtx.UNSIGNED_BYTE, new Uint8Array([28, 86, 126, 255])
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
  img.onerror = () => console.warn('[jadewave] wave plate failed to load:', url);
  img.src = url;
  return tex;
}

const progJob = startShaderProgram(gl, JADEWAVE_FS);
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
const SCENE_SEED = 51.8;

let simTime = 0, waveTime = 0, lastRaf = 0, lastDraw = 0;
let sunsetMix = 0, nightMix = 0, moodInitialized = false;
let moonCfg = { mode: 'full', date: '2000-08-15' };
let moonPhase = 0.5;
const moonAnchor = { x: 860, y: 140, r: 46 };

const actors = createJadeWaveActorsController(gl, () => {
  if (paused) renderFrame(simTime, true);
});
const moonSurface = createMoonSurfaceLoader(gl, () => {
  if (paused) renderFrame(simTime, false);
});
const plateTex = createPlateTexture(gl, 'assets/jadewave-plate.webp?v=jw1', () => {
  if (paused) renderFrame(simTime, false);
});

function sampleIconSdfCpu(px, py) {
  if (P.adaptive < 0.5 || !sdfB) return 999;
  return field.sample(sdfB, px, py);
}

function relocateMoonSpot() {
  // Position reflected Astronomical Moon on the open dark Prussian upper sea (favoring upper-right away from icons!)
  const r = Math.round(Math.max(34, Math.min(58, Math.min(W, H) * 0.062)));
  moonAnchor.r = r;

  let best = { x: Math.round(W * 0.72), y: Math.round(H * 0.16), score: -1e9 };
  const cols = 10, rows = 4;
  for (let row = 0; row <= rows; row++) {
    const py = Math.max(r * 1.4, H * (0.10 + (row / rows) * 0.16));
    for (let col = 0; col <= cols; col++) {
      const px = W * (0.28 + (col / cols) * 0.62);
      const iconClear = Math.min(180, sampleIconSdfCpu(px, py));
      const rightBias = (px / Math.max(1, W)) * 45.0;
      const score = iconClear * 1.4 + rightBias;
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
    actors.updateAndRender(t, waveTime, sampleIconSdfCpu, {
      showDolphins: P.showDolphins,
      dolphinCount: P.dolphinCount,
      showBreach: P.showBreach,
      spray: P.spray,
      flow: P.flow,
      adaptive: P.adaptive
    });
  }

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
  gl.bindTexture(gl.TEXTURE_2D, plateTex);
  gl.uniform1i(U.uPlateTex, 3);

  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, actors.underTexture);
  gl.uniform1i(U.uUnderTex, 4);

  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, actors.overTexture);
  gl.uniform1i(U.uOverTex, 5);

  gl.activeTexture(gl.TEXTURE6);
  gl.bindTexture(gl.TEXTURE_2D, moonSurface.texture);
  gl.uniform1i(U.uMoonTex, 6);

  gl.uniform2f(U.uRes, glCanvas.width, glCanvas.height);
  gl.uniform2f(U.uGrid, field.gw, field.gh);
  gl.uniform1f(U.uStep, field.step);
  gl.uniform1f(U.uDpr, dpr);
  gl.uniform1f(U.uMix, curMix);
  gl.uniform1f(U.uTime, t);
  gl.uniform1f(U.uWaveTime, waveTime);
  gl.uniform1f(U.uAdaptive, P.adaptive);
  gl.uniform1f(U.uSpray, P.spray);
  gl.uniform1f(U.uBiolum, P.biolum);
  gl.uniform1f(U.uSeed, SCENE_SEED);
  gl.uniform1f(U.uSunset, sunsetMix);
  gl.uniform1f(U.uNight, nightMix);
  gl.uniform1f(U.uMoonPhase, moonPhase);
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
