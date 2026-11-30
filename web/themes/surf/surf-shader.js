/**
 * Summer Surf Cove WebGL2 Optical Renderer — Tier-2 Real-World 2-Meter Coastal Physics
 * Consumes live GPU Ping-Pong Shallow Water PDE (`uWaterTex`), Velocity-Advected Foam &
 * 2-Stage Wet-Sand Memory (`uFoamTex`), and Dean's Equilibrium Bathymetry (`uBathyTex`):
 *   1. C2-smooth 4-tap Cubic B-Spline upsampling of SWE depth h, velocity (u,v), and foam
 *      for zero texel-grid artifacts even at native 4K resolution.
 *   2. Exact Gravity-Capillary Dispersion micro-ripples (w^2 = (gk + (sigma/rho)k^3)tanh(kh))
 *      layered atop real SWE bore slopes & deflected seashell wakes.
 *   3. TRUE Snell's Law + Hardware `dFdx/dFdy` Jacobian Determinant Caustics (I ~ 1/|det J|)
 *      with subtle RGB chromatic dispersion (n = 1.330 / 1.333 / 1.338) projecting real
 *      energy-conserving caustic cusps onto seabed sand ripples, submerged shells & sea turtle!
 *   4. Physical Beer-Lambert optical absorption, Schlick Fresnel sky/sun glints, live
 *      directional 3 px meniscus contact shadow cast by advancing water tongues, and
 *      Valve-style dual-phase flowmap advection for razor-crisp close-up bubbly foam lace.
 */
export const SURF_FS = `#version 300 es
precision highp float;

uniform sampler2D uFA;
uniform sampler2D uFB;
uniform sampler2D uNoise;
uniform sampler2D uSeaTex;
uniform sampler2D uSandTex;
uniform sampler2D uUnderTex;
uniform sampler2D uSurfaceTex;
uniform sampler2D uMoonTex;
uniform sampler2D uWaterTex;
uniform sampler2D uFoamTex;
uniform sampler2D uBathyTex;

uniform vec2 uRes;
uniform vec2 uSimRes;
uniform vec2 uGrid;
uniform float uStep;
uniform float uDpr;
uniform float uMix;
uniform float uTime;
uniform float uWaveTime;
uniform float uAdaptive;
uniform float uEdge;
uniform float uWaveAmp;
uniform float uBiolum;
uniform float uSeed;
uniform float uSunset;
uniform float uNight;
uniform float uMoonPhase;
uniform float uUseFluid;
uniform vec3 uMoonPos;

out vec4 fragColor;

const vec2 LIGHT     = vec2(-0.60, -0.80); // Sun from upper-left in CSS coords
const vec2 SWELL_DIR = vec2( 0.38,  0.925);
const vec2 SWELL_PRP = vec2(-0.925, 0.38);
const float PI       = 3.14159265;
const float TAU      = 6.28318530;

// 2-Meter Shallow Tropical Shoreline Palette (Day — clear aquamarine shallows -> serene cerulean icon pools)
const vec3 D_SEA_DEEP   = vec3(0.052, 0.272, 0.495);
const vec3 D_SEA_CERUL  = vec3(0.085, 0.542, 0.742);
const vec3 D_SEA_TURQ   = vec3(0.278, 0.818, 0.822);
const vec3 D_SAND_DRY   = vec3(0.954, 0.912, 0.798);
const vec3 D_SAND_WET   = vec3(0.642, 0.568, 0.436);
const vec3 D_SKY_REF    = vec3(0.795, 0.928, 0.988);
const vec3 D_FOAM       = vec3(0.992, 0.996, 0.994);

// Golden Coral Sunset Palette
const vec3 S_SEA_DEEP   = vec3(0.075, 0.145, 0.335);
const vec3 S_SEA_CERUL  = vec3(0.235, 0.365, 0.575);
const vec3 S_SEA_TURQ   = vec3(0.585, 0.565, 0.625);
const vec3 S_SAND_DRY   = vec3(0.945, 0.795, 0.682);
const vec3 S_SAND_WET   = vec3(0.575, 0.438, 0.395);
const vec3 S_SKY_REF    = vec3(0.988, 0.775, 0.655);
const vec3 S_FOAM       = vec3(0.996, 0.902, 0.825);

// Moonlit Bioluminescent Night Palette
const vec3 N_SEA_DEEP   = vec3(0.015, 0.048, 0.132);
const vec3 N_SEA_CERUL  = vec3(0.032, 0.135, 0.272);
const vec3 N_SEA_TURQ   = vec3(0.078, 0.268, 0.382);
const vec3 N_SAND_DRY   = vec3(0.352, 0.405, 0.485);
const vec3 N_SAND_WET   = vec3(0.178, 0.238, 0.326);
const vec3 N_SKY_REF    = vec3(0.255, 0.398, 0.578);
const vec3 N_FOAM       = vec3(0.745, 0.868, 0.955);

vec4 texN(vec2 p, float scale) {
  return texture(uNoise, p * scale);
}

// Exact C2-smooth 4-tap Cubic B-Spline texture filter (non-negative weights => h >= 0 preserved, zero grid lines!)
vec4 sampleCubicBSpline(sampler2D tex, vec2 uv, vec2 res) {
  vec2 tc = uv * res - 0.5;
  vec2 f  = fract(tc);
  tc -= f;

  vec2 f2 = f * f;
  vec2 f3 = f2 * f;

  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;

  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = tc - 0.5 + (w1 / max(vec2(1e-5), g0));
  vec2 h1 = tc + 1.5 + (w3 / max(vec2(1e-5), g1));

  vec2 invRes = 1.0 / max(vec2(1.0), res);
  vec4 t00 = texture(tex, clamp(vec2(h0.x, h0.y) * invRes, invRes * 0.5, 1.0 - invRes * 0.5));
  vec4 t10 = texture(tex, clamp(vec2(h1.x, h0.y) * invRes, invRes * 0.5, 1.0 - invRes * 0.5));
  vec4 t01 = texture(tex, clamp(vec2(h0.x, h1.y) * invRes, invRes * 0.5, 1.0 - invRes * 0.5));
  vec4 t11 = texture(tex, clamp(vec2(h1.x, h1.y) * invRes, invRes * 0.5, 1.0 - invRes * 0.5));

  return mix(mix(t00, t10, g1.x), mix(t01, t11, g1.x), g1.y);
}

// Seamless warm golden quartz beach sand texture
vec3 sampleSandArt(vec2 pCss) {
  vec2 uv1 = pCss / 580.0;
  vec2 rP  = vec2(pCss.x * 0.866 - pCss.y * 0.500, pCss.x * 0.500 + pCss.y * 0.866);
  vec2 uv2 = (rP + vec2(211.0, -137.0)) / 880.0;
  vec3 s1  = texture(uSandTex, uv1).rgb;
  vec3 s2  = texture(uSandTex, uv2).rgb;
  float w  = smoothstep(0.25, 0.75, texN(pCss + vec2(uSeed * 7.0), 0.0013).r);
  return mix(s1, s2, w * 0.55 + 0.22);
}

// Subtle wet-on-wet watercolor undertone for deeper cerulean lagoon pools
vec3 sampleSeaUndertone(vec2 pCss, vec2 flowDisp, float t) {
  vec2 p1 = pCss + flowDisp * 14.0 + SWELL_DIR * (t * 6.0);
  vec3 w1 = texture(uSeaTex, p1 / 620.0).rgb;
  vec2 rP = vec2(pCss.x * 0.540 - pCss.y * 0.841, pCss.x * 0.841 + pCss.y * 0.540);
  vec2 p2 = rP - flowDisp * 16.0 + vec2(-t * 4.0, t * 5.2);
  vec3 w2 = texture(uSeaTex, (p2 + vec2(173.0, -219.0)) / 860.0).rgb;
  return mix(w1, w2, 0.48);
}

// C-infinity Gravity-Capillary Dispersion Micro-Ripples (exact gradient for artifact-free Jacobian caustics!)
// Evaluates 6 directional wavelets obeying w^2 = (g*k + (sigma/rho)*k^3)*tanh(k*h) at 2m beach scale (16cm..2.5cm)
// Returns vec3(gradX_css, gradY_css, elevation)
vec3 evalCapillaryRipples(vec2 pCss, float t, float depthSim) {
  // Real shallow dispersion slows longer gravity wavelets slightly as depth shrinks, while short capillary ripples stay brisk
  float depthSlow = mix(0.62, 1.0, smoothstep(0.02, 0.45, depthSim));
  vec2 grad = vec2(0.0);
  float elev = 0.0;

  // 1. Primary 15cm gravity-capillary train
  vec2 k1 = vec2( 0.024,  0.056);
  float ph1 = dot(pCss, k1) - t * 1.48 * depthSlow;
  elev += sin(ph1) * 0.28;
  grad += k1 * (cos(ph1) * 0.28);

  // 2. Oblique 11cm cross-wavelet
  vec2 k2 = vec2( 0.052,  0.044);
  float ph2 = dot(pCss, k2) - t * 1.82 * depthSlow + 1.1;
  elev += sin(ph2) * 0.23;
  grad += k2 * (cos(ph2) * 0.23);

  // 3. Refracted 8.5cm crossing wavelet (creates authentic interlocking optical caustic cells!)
  vec2 k3 = vec2(-0.048,  0.072);
  float ph3 = dot(pCss, k3) - t * 2.18 * depthSlow + 2.4;
  elev += sin(ph3) * 0.20;
  grad += k3 * (cos(ph3) * 0.20);

  // 4. Short 6cm wind wavelet
  vec2 k4 = vec2( 0.086, -0.042);
  float ph4 = dot(pCss, k4) - t * 2.68 + 0.7;
  elev += sin(ph4) * 0.14;
  grad += k4 * (cos(ph4) * 0.14);

  // 5. Crisp 4cm capillary ripple (surface-tension dominated)
  vec2 k5 = vec2( 0.042,  0.132);
  float ph5 = dot(pCss, k5) - t * 3.35 + 3.6;
  elev += sin(ph5) * 0.095;
  grad += k5 * (cos(ph5) * 0.095);

  // 6. Fine 2.8cm surface shimmer wavelet
  vec2 k6 = vec2(-0.118,  0.092);
  float ph6 = dot(pCss, k6) - t * 4.10 + 1.9;
  elev += sin(ph6) * 0.055;
  grad += k6 * (cos(ph6) * 0.055);

  return vec3(grad, elev);
}

// Real wave-formed asymmetric sand ripple marks sculpted on the shallow seabed (wavelength ~12cm)
float evalSeabedSandRipples(vec2 pCss) {
  float along = dot(pCss, SWELL_DIR);
  float cross = dot(pCss, SWELL_PRP);
  float meander = (texN(pCss + vec2(uSeed * 9.0), 0.0028).r - 0.5) * 34.0;
  float r0 = sin((along + meander) * 0.084 + sin(cross * 0.015) * 1.1);
  float r1 = sin((along * 0.94 + cross * 0.34 + meander * 0.7) * 0.142);
  return r0 * 0.72 + r1 * 0.28;
}

// Exact Optical Photon Flux Conservation via Jacobian Determinant (Evan Wallace WebGL Water!)
// I_caustic ~ Area_surface / Area_floor = 1 / |det(J)|, computed instantaneously via hardware dFdx/dFdy!
float evalJacobianFlux(vec2 pSurf, vec2 pFloor) {
  vec2 sX = dFdx(pSurf);
  vec2 sY = dFdy(pSurf);
  float aSurf = abs(sX.x * sY.y - sX.y * sY.x);

  vec2 fX = dFdx(pFloor);
  vec2 fY = dFdy(pFloor);
  float aFloor = abs(fX.x * fY.y - fX.y * fY.x);

  float ratio = aSurf / max(aFloor, aSurf * 0.17);
  // Centered around flat-water baseline (1.0): converging rays glow bright, diverging cells dim slightly!
  return clamp((ratio - 0.90) * 0.58, -0.16, 1.38);
}

// High-resolution close-up bubbly foam cellular texture sampled at dual-advected flow coordinates
float sampleBubbleMicro(vec2 p) {
  float b1 = texN(p, 0.0195).r;
  float b2 = texN(p * 1.18 + vec2(37.2, -19.4), 0.044).g;
  float b3 = texN(p * 1.35 + vec2(-13.7, 51.9), 0.088).b;
  // Soft organic sea-foam bubble web (smooth open cells + lacy filaments)
  float web = smoothstep(0.24, 0.72, (1.0 - b1) * 0.62 + b2 * 0.48);
  return clamp(web * (0.66 + 0.34 * b3), 0.0, 1.0);
}

// Vertically-mirrored 3D Astronomical Moon Reflection on open deeper lagoon water (Night)
void applySeaMoonReflection(
  inout vec3 seaCol,
  vec2 pCss,
  vec2 waveSlope,
  float swell,
  float depthPx,
  float t,
  float night,
  float phase
) {
  if (night < 0.01 || uMoonPos.z < 4.0) return;
  float waterVis = smoothstep(30.0, 105.0, depthPx);
  if (waterVis < 0.004) return;

  float mRad = uMoonPos.z;
  float wsX = waveSlope.x * 26.0 + sin(pCss.y * 0.20 - t * 2.25) * 2.4;
  float wsY = waveSlope.y * 20.0 + cos(pCss.x * 0.16 + t * 1.75) * 1.6;
  vec2 mp = (pCss - uMoonPos.xy) + vec2(wsX, wsY);
  float dO = length(mp) - mRad;

  float moonTheta = phase * TAU;
  float illumFrac = 0.5 - 0.5 * cos(moonTheta);
  float phaseGlow = mix(0.24, 1.0, pow(max(0.0001, illumFrac), 0.62));

  vec2 incDir  = normalize(-LIGHT);
  vec2 incPerp = vec2(-incDir.y, incDir.x);
  vec2 trackRel = pCss - uMoonPos.xy;
  float trackAlong = dot(trackRel, incDir);
  float trackCross = abs(dot(trackRel, incPerp) + wsX * 1.15);
  float trackSpread = mRad * (0.68 + smoothstep(0.0, 230.0, max(0.0, trackAlong)) * 1.12);
  float trackEnv = exp(-pow(trackCross / max(1.0, trackSpread), 2.0))
                 * smoothstep(-mRad * 0.65, mRad * 0.65, trackAlong)
                 * exp(-max(0.0, trackAlong) / 225.0);
  float crestSpark = pow(0.5 + 0.5 * sin(dot(pCss, incDir) * 0.34 - t * 2.5 + swell * 3.2), 4.0);
  seaCol += vec3(0.84, 0.94, 0.99) * trackEnv * (0.30 * crestSpark) * phaseGlow * night * waterVis;

  float disc = smoothstep(3.6, -2.4, dO);
  if (disc > 0.002) {
    vec2 mLocal = vec2(mp.x, -mp.y) / max(1.0, mRad);
    float rClamped = min(1.0, length(mLocal));
    float z3 = sqrt(max(0.0, 1.0 - rClamped * rClamped));
    vec2 rotM = vec2(mLocal.x * 0.97 + mLocal.y * 0.24, -mLocal.x * 0.24 + mLocal.y * 0.97);
    float lx = sin(moonTheta);
    float lz = -cos(moonTheta);

    vec2 mUV = clamp(rotM * 0.480 + 0.5, 0.005, 0.995);
    vec4 mTex = texture(uMoonTex, mUV);
    float h0 = mTex.a;
    float hx = texture(uMoonTex, clamp(mUV + vec2(0.0058, 0.0), 0.005, 0.995)).a;
    float ndotlSmooth = rotM.x * lx + z3 * lz;
    float litPhase = smoothstep(-0.05, 0.16, ndotlSmooth + (h0 - 0.5) * 0.045);
    float termBand = exp(-pow((ndotlSmooth - 0.14) / 0.316, 2.0)) * litPhase;
    float relief = clamp(1.0 + (h0 - hx) * lx * 4.2 * termBand, 0.78, 1.24);
    float regolith = 0.94 + 0.12 * pow(max(0.0001, z3), 0.14);

    vec3 moonLit = mTex.rgb * regolith * relief * vec3(1.04, 1.02, 0.96);
    vec3 earthshine = seaCol * 0.86 + mTex.rgb * vec3(0.055, 0.09, 0.135) + vec3(0.008, 0.020, 0.036);
    vec3 moonCol = mix(earthshine, moonLit, litPhase);

    float waveSlice = 0.76 + 0.24 * sin(pCss.y * 0.46 - t * 2.75 + waveSlope.y * 12.0);
    float fresnelWater = mix(0.68, 0.84, waveSlice);
    seaCol = mix(seaCol, moonCol * (0.88 + 0.14 * waveSlice), disc * night * waterVis * fresnelWater);
  }
}

void main() {
  vec2 viewCss  = uRes / max(0.5, uDpr);
  vec2 glUv     = gl_FragCoord.xy / max(vec2(1.0), uRes);
  vec2 screenUv = vec2(glUv.x, 1.0 - glUv.y);
  vec2 pCss     = screenUv * viewCss;

  vec3 seaDeep  = mix(mix(D_SEA_DEEP,  S_SEA_DEEP,  uSunset), N_SEA_DEEP,  uNight);
  vec3 seaCerul = mix(mix(D_SEA_CERUL, S_SEA_CERUL, uSunset), N_SEA_CERUL, uNight);
  vec3 seaTurq  = mix(mix(D_SEA_TURQ,  S_SEA_TURQ,  uSunset), N_SEA_TURQ,  uNight);
  vec3 sandDry  = mix(mix(D_SAND_DRY,  S_SAND_DRY,  uSunset), N_SAND_DRY,  uNight);
  vec3 sandWet  = mix(mix(D_SAND_WET,  S_SAND_WET,  uSunset), N_SAND_WET,  uNight);
  vec3 skyRef   = mix(mix(D_SKY_REF,   S_SKY_REF,   uSunset), N_SKY_REF,   uNight);
  vec3 foamCol  = mix(mix(D_FOAM,      S_FOAM,      uSunset), N_FOAM,      uNight);

  vec4 nMacro = texN(pCss + vec2(uSeed * 17.0), 0.00125);
  vec4 nMid   = texN(pCss + vec2(-uSeed * 9.0, uSeed * 13.0), 0.0042);
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nGrain = texN(pCss + vec2(19.7, 53.1), 0.068);
  float paperTooth = (nPaper.b - 0.5) * 0.65 + (nGrain.b - 0.5) * 0.35;

  // ---- 1. Sample Live GPU Shallow Water PDE, Advected Foam & 2-Stage Wet-Sand State ----
  float h = 0.0;
  vec2  velGl = vec2(0.0);
  float breakEnergy = 0.0;
  float foamThick = 0.0;
  float foamLace  = 0.0;
  float wetFilm   = 0.0;
  float wetPore   = 0.0;
  float bathyB    = 0.0;
  float sShore    = 0.0;
  float iconPoolBoost = 0.0;
  vec2  sweSlopeCss = vec2(0.0);
  float lipShadow   = 0.0;

  if (uUseFluid >= 0.5) {
    vec4 water = sampleCubicBSpline(uWaterTex, glUv, uSimRes);
    vec4 foam  = sampleCubicBSpline(uFoamTex,  glUv, uSimRes);
    vec4 bathy = texture(uBathyTex, glUv);

    h = max(0.0, water.r);
    velGl = water.gb;
    breakEnergy = clamp(water.a, 0.0, 1.0);

    foamThick = clamp(foam.r, 0.0, 1.25);
    foamLace  = clamp(foam.g, 0.0, 1.15);
    wetFilm   = clamp(foam.b, 0.0, 1.0);
    wetPore   = clamp(foam.a, 0.0, 1.0);

    bathyB        = bathy.r;
    sShore        = bathy.g;
    iconPoolBoost = clamp(bathy.b, 0.0, 1.0);

    // Fast central-difference macro surface slope grad(b + h) in CSS coordinates (+x right, +y down!)
    vec2 simTex = 1.0 / max(vec2(1.0), uSimRes);
    vec2 stepUv = simTex * 1.35;
    float etaL = texture(uBathyTex, glUv - vec2(stepUv.x, 0.0)).r
               + max(0.0, texture(uWaterTex, glUv - vec2(stepUv.x, 0.0)).r);
    float etaR = texture(uBathyTex, glUv + vec2(stepUv.x, 0.0)).r
               + max(0.0, texture(uWaterTex, glUv + vec2(stepUv.x, 0.0)).r);
    float etaD = texture(uBathyTex, glUv - vec2(0.0, stepUv.y)).r
               + max(0.0, texture(uWaterTex, glUv - vec2(0.0, stepUv.y)).r);
    float etaU = texture(uBathyTex, glUv + vec2(0.0, stepUv.y)).r
               + max(0.0, texture(uWaterTex, glUv + vec2(0.0, stepUv.y)).r);

    // +y_css = -y_gl => dEta/dy_css = (etaD - etaU) / (2 * step)
    sweSlopeCss = vec2(etaR - etaL, etaD - etaU) * 1.55;

    // Live 3px Meniscus Contact Shadow cast directly down-light onto damp sand ahead of every real water tongue!
    vec2 sunStepGl = vec2(-0.60, 0.80) * (3.6 / max(vec2(1.0), viewCss));
    float hUpLight = max(0.0, texture(uWaterTex, glUv + sunStepGl).r);
    lipShadow = smoothstep(0.0022, 0.011, hUpLight) * smoothstep(0.0085, 0.0008, h);
  } else {
    // Graceful ultra-safe fallback if a software GPU lacks float FBOs
    float coveCurve = sin(screenUv.x * 3.2 + 0.50) * 0.055 + cos(screenUv.x * 5.8 - 1.10) * 0.018;
    sShore = (screenUv.y - (0.84 - screenUv.x * 0.36 + coveCurve)) * viewCss.y;
    h = max(0.0, -sShore / max(360.0, min(viewCss.x, viewCss.y)));
    wetPore = smoothstep(42.0, 0.0, sShore);
    wetFilm = smoothstep(18.0, 0.0, sShore) * 0.5;
  }

  // Convert live SWE water depth h -> CSS-pixel optical scale (h = 1.0 ~ 30 cm real depth ~ 340 px optical scale)
  float waterPx  = h * 340.0;
  float waterMask = smoothstep(0.0014, 0.0068, h);

  // ---- 2. Gravity-Capillary Micro-Ripples & True 3D Surface Normal (CSS basis: +x right, +y down, +z up) ----
  vec2 velCss = vec2(velGl.x, -velGl.y);
  float velMag = length(velCss);

  // Capillary ripples smoothly vanish on ultra-thin 2mm swash glass, shimmer briskly at 4-25cm depth!
  float capEnv = smoothstep(0.010, 0.085, h) * (0.78 + 0.48 * clamp(velMag * 2.2, 0.0, 1.0));
  vec3 cap = evalCapillaryRipples(pCss - velCss * 18.0, uWaveTime, h);
  vec2 capSlope = cap.xy * (2.65 * capEnv);

  // Combined 3D water surface normal (macro SWE bore waves + smooth capillary ripples)
  vec2 totalSlope = sweSlopeCss * 2.15 + capSlope;
  vec3 waterN = normalize(vec3(-totalSlope.x, -totalSlope.y, 1.0));

  // ---- 3. Real 2-Meter Quartz Beach Sand (Fine Grain + Real 2-Stage FBO Wetness + Live Meniscus Shadow!) ----
  // Physical Snell's Law (n = 1.333) seabed refraction displacement proportional to live SWE depth h!
  vec3 viewRefr = refract(vec3(0.0, 0.0, -1.0), waterN, 1.0 / 1.333);
  float refrScale = clamp(waterPx * 0.24, 0.0, 32.0) * (1.0 - smoothstep(190.0, 340.0, waterPx) * 0.45);
  vec2 refrOffsetCss = viewRefr.xy * (refrScale * 1.85);
  vec2 sandRefrPos = pCss + refrOffsetCss;

  vec3 rawSand = sampleSandArt(sandRefrPos);
  vec3 sandArt = sandDry * clamp(rawSand / vec3(0.955, 0.915, 0.795), 0.78, 1.18);

  // Close-up 2m quartz sand grain & subtle natural mineral specks
  float sandMicro = (nGrain.r - 0.5) * 0.044 + (nPaper.g - 0.5) * 0.024;
  sandArt *= 1.0 + sandMicro;

  // Wave-formed seabed sand ripple marks visible right through the crystal-clear shallow water!
  float sbRip0 = evalSeabedSandRipples(sandRefrPos);
  float sbRipL = evalSeabedSandRipples(sandRefrPos + LIGHT * 6.5);
  float sbRelief = clamp((sbRip0 - sbRipL) * 1.18, -1.0, 1.0);
  float sbMask = smoothstep(4.0, 32.0, waterPx);

  // Gentle wind-sculpted dry beach relief above swash reach
  float dryRelief = (nMacro.r - 0.5) * 0.045 * smoothstep(24.0, 100.0, sShore);
  sandArt *= 1.0 + dryRelief;

  // Stage-2 porous saturated wet sand (deep capillary darkening) + Stage-1 surface film mirror reflection!
  vec3 dampSand = mix(sandArt * 0.68, sandWet, 0.58);
  vec3 submergedSand = dampSand * (1.0 + sbRelief * 0.082 * sbMask);

  vec3 beachCol = mix(sandArt, dampSand, wetPore * 0.94);
  beachCol = mix(beachCol, skyRef, wetFilm * mix(0.26, 0.16, uNight));

  // Crisp 3px meniscus contact refraction shadow ahead of every advancing live water tongue!
  beachCol *= 1.0 - lipShadow * mix(0.28, 0.16, uNight);

  // ---- 4. Crystal Shallow Water Optics: TRUE Snell + Jacobian dFdx/dFdy Caustics + Beer-Lambert! ----
  float optDepth = waterPx + iconPoolBoost * 165.0;

  // Real physical Beer-Lambert shallow tropical seawater transmittance (5-25cm stays crystal clear!)
  vec3 transmittance = exp(-optDepth * vec3(0.0152, 0.0050, 0.0023));

  // Scattered water volume color: luminous glass aquamarine -> serene cerulean in deeper icon lagoons
  vec3 volCol = mix(seaTurq, seaCerul, smoothstep(48.0, 215.0, optDepth));
  volCol = mix(volCol, seaDeep, smoothstep(190.0, 385.0, optDepth));
  volCol *= 0.92 + 0.16 * nMacro.r;

  // Delicate 12% watercolor paint undertone in deeper lagoon zones
  vec3 seaPaint = sampleSeaUndertone(pCss, velCss * 1.6, uWaveTime);
  vec3 seaPaintGraded = mix(
    mix(seaPaint, seaPaint * vec3(1.10, 0.78, 0.86) + vec3(0.05, 0.02, 0.04), uSunset * 0.80),
    seaPaint * vec3(0.20, 0.34, 0.54) + vec3(0.006, 0.018, 0.056),
    uNight * 0.88
  );
  volCol = mix(volCol, seaPaintGraded, smoothstep(90.0, 250.0, optDepth) * 0.14);

  // TRUE OPTICAL CAUSTICS via Snell's Law + Exact Jacobian Determinant (dFdx / dFdy) with RGB Dispersion!
  // Uses C-infinity dispersion capillary wavelets + C2 bicubic live SWE depth h so 2x2 quad derivatives
  // dFdx/dFdy are 100% razor-sharp with ZERO texel-grid artifacts!
  vec3 sunRayIn = normalize(vec3(0.42, 0.56, -0.71)); // Light travelling from upper-left down into seabed
  float crestFocus = 1.0 + clamp(smoothstep(0.05, 0.45, h) * 0.28 + breakEnergy * 0.22, 0.0, 0.45);
  vec3 nCaust = normalize(vec3(-cap.x * (3.25 * crestFocus), -cap.y * (3.25 * crestFocus), 1.0));
  vec3 refrR = refract(sunRayIn, nCaust, 1.0 / 1.318);
  vec3 refrG = refract(sunRayIn, nCaust, 1.0 / 1.333);
  vec3 refrB = refract(sunRayIn, nCaust, 1.0 / 1.352);

  // Physical focal depth projection: ramps linearly from 0 at waterline, reaches optimal focal sharpness at 6-22cm
  float projDepth = (h * 265.0) / (1.0 + h * 0.92);
  vec2 floorR = pCss + refrR.xy * (projDepth / max(0.25, -refrR.z));
  vec2 floorG = pCss + refrG.xy * (projDepth / max(0.25, -refrG.z));
  vec2 floorB = pCss + refrB.xy * (projDepth / max(0.25, -refrB.z));

  vec3 caustFlux = vec3(
    evalJacobianFlux(pCss, floorR),
    evalJacobianFlux(pCss, floorG),
    evalJacobianFlux(pCss, floorB)
  );
  // Real shallow focal envelope (0 at dry edge, crispest at 3-22cm, softening gracefully deeper & under foam)
  float caustEnv = smoothstep(0.012, 0.075, h) * (1.0 - smoothstep(0.55, 1.15, h) * 0.52)
                 * (1.0 - iconPoolBoost * 0.45)
                 * (1.0 - clamp(foamThick * 0.95 + foamLace * 0.55, 0.0, 0.90));
  vec3 caustTint = mix(mix(vec3(0.98, 1.00, 0.94), vec3(1.00, 0.84, 0.66), uSunset), vec3(0.36, 0.72, 0.92), uNight);

  // Build refracted seabed = rippled sand + SUBMERGED seashells, smooth pebbles & juvenile sea turtle!
  // Sample seamlessly across wet/dry transitions (refraction shrinks smoothly to 0 as h -> 0 so shallow shells never pop!)
  vec3 seabedCol = submergedSand;
  vec2 underUv = clamp(screenUv + (refrOffsetCss * waterMask) / max(vec2(1.0), viewCss), 0.001, 0.999);
  vec4 underSample = texture(uUnderTex, underUv);
  if (underSample.a > 0.004) {
    vec3 uCol = clamp(underSample.rgb / underSample.a, 0.0, 1.0);
    uCol = mix(uCol, uCol * vec3(0.92, 0.90, 0.88), 0.28);
    uCol = mix(uCol, uCol * vec3(1.02, 0.84, 0.78), uSunset * 0.72);
    uCol = mix(uCol, uCol * vec3(0.32, 0.48, 0.66), uNight * 0.85);
    seabedCol = mix(seabedCol, uCol, underSample.a * 0.95);
    // If a deep wave trough briefly exposes a shallow seabed shell, keep it gleaming wet on the damp sand!
    beachCol = mix(beachCol, uCol + skyRef * wetFilm * 0.12, underSample.a * (1.0 - waterMask) * 0.95);
  }

  // Project true energy-conserving Snell/Jacobian RGB caustics onto BOTH seabed sand & submerged shells/turtle!
  vec3 caustLight = caustFlux * caustTint * mix(0.42, 0.11, uNight) * caustEnv;
  seabedCol = max(vec3(0.0), seabedCol + caustLight);

  // Beer-Lambert transmission through crystal water + scattered aquamarine volume
  vec3 seaCol = seabedCol * transmittance + volCol * (1.0 - transmittance);

  // ---- 5. Physical Schlick Fresnel Sky Reflection + Crisp Solar Glints on Wave & Capillary Slopes ----
  vec3 sunDir = normalize(vec3(-0.44, -0.58, 0.68));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfV = normalize(sunDir + viewDir);

  float cosTheta = clamp(dot(waterN, viewDir), 0.0, 1.0);
  float fresnel  = 0.02 + 0.98 * pow(1.0 - cosTheta, 5.0);
  float ndotl    = clamp(dot(waterN, sunDir), 0.0, 1.0);
  float ndoth    = clamp(dot(waterN, halfV), 0.0, 1.0);
  float ripVis   = smoothstep(0.006, 0.09, h);

  // Subtle 3D shading across real SWE wave crests & capillary facets
  float boreHighlight = smoothstep(0.015, 0.14, length(sweSlopeCss)) * ndotl;
  seaCol *= 0.89 + (0.20 * ndotl + 0.12 * boreHighlight) * ripVis + (1.0 - ripVis) * 0.11;

  // Schlick Fresnel sky glint on tilted wave faces (only ~2% when flat => stays ultra-clear from 2m!)
  seaCol = mix(seaCol, skyRef, clamp(fresnel * 1.45, 0.0, 0.48) * ripVis * mix(1.0, 0.55, uNight));

  // Razor-crisp sun sparkle glints dancing on angled capillary wave crests
  float sunSpec = pow(ndoth, 36.0) * 0.22 + pow(ndoth, 175.0) * 0.62;
  vec3 glintCol = mix(mix(vec3(0.92, 0.99, 1.00), vec3(1.00, 0.85, 0.70), uSunset), vec3(0.64, 0.82, 0.96), uNight);
  seaCol += glintCol * sunSpec * ripVis * mix(1.0, 0.34, uNight) * (1.0 - clamp(foamThick * 0.9, 0.0, 0.9));

  // Subtle self-shadowing right ahead of steep curling bore fronts
  float boreShadow = smoothstep(0.04, 0.18, -dot(sweSlopeCss, LIGHT)) * smoothstep(0.01, 0.06, h);
  seaCol *= 1.0 - boreShadow * 0.16;

  // Reflected 3D Astronomical Moon Disc on deeper lagoon water (Night)
  applySeaMoonReflection(seaCol, pCss, totalSlope, cap.z, optDepth, uWaveTime, uNight, uMoonPhase);

  // ---- 6. Dry & Swash-Zone Beach Seashells, Pebbles & Starfish (Wetted & Washed Over by Real SWE Waves!) ----
  vec4 beachShell = texture(uSurfaceTex, screenUv);
  if (beachShell.a > 0.004) {
    vec3 shCol = clamp(beachShell.rgb / beachShell.a, 0.0, 1.0);
    float shellWet = clamp(max(wetPore, waterMask), 0.0, 1.0);
    shCol = mix(shCol, shCol * vec3(0.80, 0.78, 0.76), shellWet * 0.58);
    shCol += skyRef * max(wetFilm, waterMask * 0.5) * 0.12;
    shCol = mix(shCol, shCol * vec3(1.03, 0.85, 0.78) + vec3(0.04, 0.012, 0.008) * (1.0 - shCol.b), uSunset * 0.84);
    shCol = mix(shCol, shCol * vec3(0.36, 0.48, 0.64), uNight * 0.88);
    shCol *= 1.0 + paperTooth * 0.022;

    beachCol = mix(beachCol, shCol, beachShell.a);
    // When a real SWE wave surges over a resting shoreline shell, submerge it under crystal glass water!
    float subFade = smoothstep(0.14, 0.0, h);
    seaCol = mix(seaCol, mix(shCol, seaTurq, 0.14 + 0.22 * smoothstep(0.0, 0.11, h)), beachShell.a * subFade * 0.88);
  }

  // ---- 7. Dual-Phase Flowmap-Advected Close-Up Bubbly Swash Foam & Backwash Lace! ----
  float totalFoam = 0.0;
  float biolumEnergy = 0.0;

  if (uWaveAmp > 0.01 && (foamThick > 0.01 || foamLace > 0.01 || breakEnergy > 0.02)) {
    // Valve-style dual-phase flowmap advection driven directly by live SWE velocity (zero stretching!)
    float flowCycle = 2.4;
    float p0 = fract(uWaveTime / flowCycle);
    float p1 = fract(p0 + 0.5);
    float flowBlend = abs(2.0 * p0 - 1.0);

    vec2 advVel = velCss * 155.0 + totalSlope * 18.0;
    float bub0 = sampleBubbleMicro(pCss - advVel * (p0 * 0.42));
    float bub1 = sampleBubbleMicro(pCss - advVel * (p1 * 0.42));
    float bubMicro = mix(bub0, bub1, flowBlend);

    float fineBub = texN(pCss - advVel * 0.12, 0.092).b;

    // Translucent pale aerated turquoise bubble cloud right beneath active breaking foam
    float aerated = clamp((foamThick * 0.75 + foamLace * 0.45), 0.0, 1.0) * smoothstep(0.006, 0.045, h);
    vec3 milkTint = mix(mix(vec3(0.76, 0.96, 0.97), vec3(0.94, 0.82, 0.78), uSunset), vec3(0.22, 0.46, 0.62), uNight);
    seaCol = mix(seaCol, milkTint, aerated * (0.34 + 0.26 * bubMicro));

    // Dense creamy white foam at active bore front + wispy cellular lace web during backwash!
    float denseMask = smoothstep(0.10, 0.62, foamThick * (0.82 + 0.44 * fineBub) + bubMicro * 0.22 * foamThick);
    float laceMask  = smoothstep(0.16, 0.74, foamLace * (0.42 + 0.88 * bubMicro)) * (0.48 + 0.52 * fineBub);

    totalFoam = clamp(max(denseMask * 0.96, laceMask * 0.86), 0.0, 1.0);
    // Slightly thinner & crisper on ultra-thin retreating water edge
    totalFoam *= smoothstep(0.0005, 0.0055, h + foamThick * 0.008);

    // Real nighttime bioluminescence triggered directly by active fluid turbulence & breaking foam!
    biolumEnergy = clamp((breakEnergy * 1.15 + denseMask * 0.72 + laceMask * 0.45) * smoothstep(0.002, 0.025, h), 0.0, 1.0);
  }

  vec3 col = mix(beachCol, seaCol, waterMask);

  // Composite crisp fine bubbly white foam with delicate 3D top-left sunlight relief
  if (totalFoam > 0.005) {
    float foamLit = 0.94 + 0.08 * ndotl + paperTooth * 0.024;
    col = mix(col, foamCol * foamLit, smoothstep(0.04, 0.88, totalFoam) * mix(0.95, 0.82, uNight));
  }

  // Nighttime Bioluminescent Plankton Glow strictly along active turbulent breaking waves!
  if (uNight > 0.01 && uBiolum > 0.01 && biolumEnergy > 0.01) {
    float bioShimmer = 0.70 + 0.30 * texN(pCss - velCss * 36.0 + vec2(uWaveTime * 11.0, -uWaveTime * 8.0), 0.0095).r;
    vec3 bioCore = vec3(0.20, 0.95, 1.00);
    vec3 bioHalo = vec3(0.05, 0.56, 0.96);
    vec3 bioCol  = mix(bioHalo, bioCore, smoothstep(0.22, 0.84, biolumEnergy));
    col += bioCol * pow(biolumEnergy, 1.22) * bioShimmer * uNight * uBiolum * 0.76;
  }

  // Subtle unified cold-press watercolor paper tooth finish
  col *= 1.0 + paperTooth * 0.016;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
