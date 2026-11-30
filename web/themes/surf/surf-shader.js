/**
 * Summer Surf Cove WebGL2 Shader — Continuous Synchronized Ocean Physics & Watercolor Edition
 * Blends 75% true aerial coastal water optics with 25% matte Studio Ghibli watercolor warmth:
 *   1. ONE unified 3-wave shoaling-to-swash physics cycle: every individual wave rolls in from deep
 *      sapphire sea, decelerates naturally in shallow turquoise water, pitches up and curls into
 *      ragged frothy foam, surges continuously UP onto the golden sand as swash, pauses, and slides
 *      smoothly back down leaving glistening sky-reflective wet sand that dries naturally!
 *   2. 6-octave directional liquid surface normals (JONSWAP-style angular spread) with silky sky
 *      Fresnel reflection, sunlit ripple glints, and zero repetitive stripes or blotchy marble stains.
 *   3. Physical Beer-Lambert exponential spectral absorption revealing wave-refracted golden seabed
 *      sand, smooth interference sunlight caustics, and submerged emerald sea turtles below the surface.
 *   4. Organic rounded bubbly seafoam (fluid-warped FBM pores + translucent aerated milky wake,
 *      zero polygonal Voronoi wireframe fences!) + crisp 3px swash water-lip contact shadow on wet sand.
 *   5. Tropical Summer Day · Golden Coral Sunset · Moonlit Bioluminescent Night (wave-triggered cyan
 *      plankton glow + wave-sliced 3D astronomical Moon reflection, zero circular halo rings).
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

uniform vec2 uRes;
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
uniform vec3 uMoonPos;

out vec4 fragColor;

const vec2 LIGHT     = vec2(-0.60, -0.80);
const vec2 SWELL_DIR = vec2(0.38, 0.925);   // Perpendicular to diagonal tropical beach
const vec2 SWELL_PRP = vec2(-0.925, 0.38);
const float PI       = 3.14159265;
const float TAU      = 6.28318530;

// Tropical Summer Day Palette (aerial tropical clarity + harmonious watercolor warmth)
const vec3 D_SEA_DEEP   = vec3(0.036, 0.185, 0.425);
const vec3 D_SEA_CERUL  = vec3(0.045, 0.435, 0.765);
const vec3 D_SEA_TURQ   = vec3(0.185, 0.765, 0.815);
const vec3 D_SAND_DRY   = vec3(0.952, 0.908, 0.792);
const vec3 D_SAND_WET   = vec3(0.675, 0.602, 0.468);
const vec3 D_SKY_REF    = vec3(0.765, 0.905, 0.975);
const vec3 D_FOAM       = vec3(0.988, 0.994, 0.992);

// Golden Coral Sunset Palette
const vec3 S_SEA_DEEP   = vec3(0.068, 0.125, 0.315);
const vec3 S_SEA_CERUL  = vec3(0.205, 0.318, 0.555);
const vec3 S_SEA_TURQ   = vec3(0.565, 0.535, 0.605);
const vec3 S_SAND_DRY   = vec3(0.942, 0.788, 0.675);
const vec3 S_SAND_WET   = vec3(0.595, 0.455, 0.415);
const vec3 S_SKY_REF    = vec3(0.985, 0.765, 0.645);
const vec3 S_FOAM       = vec3(0.995, 0.895, 0.818);

// Moonlit Bioluminescent Night Palette
const vec3 N_SEA_DEEP   = vec3(0.012, 0.042, 0.122);
const vec3 N_SEA_CERUL  = vec3(0.025, 0.112, 0.248);
const vec3 N_SEA_TURQ   = vec3(0.065, 0.245, 0.368);
const vec3 N_SAND_DRY   = vec3(0.345, 0.398, 0.478);
const vec3 N_SAND_WET   = vec3(0.178, 0.238, 0.328);
const vec3 N_SKY_REF    = vec3(0.245, 0.385, 0.565);
const vec3 N_FOAM       = vec3(0.735, 0.858, 0.948);

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec4 texN(vec2 p, float scale) {
  return texture(uNoise, p * scale);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / max(0.001, k), 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sampleField(vec2 pCss) {
  vec2 uv = (pCss / uStep + 0.5) / uGrid;
  float a = textureLod(uFA, uv, 0.0).r;
  float b = textureLod(uFB, uv, 0.0).r;
  return mix(a, b, uMix);
}

// Graceful diagonal tropical cove coastline (matches surf-scene.js 1:1!)
float evalNaturalBaySdf(vec2 pCss, vec2 viewCss) {
  vec2 uv = pCss / max(vec2(1.0), viewCss);
  float coveCurve = sin(uv.x * 3.2 + 0.50) * 0.055 + cos(uv.x * 5.8 - 1.10) * 0.018;
  float shoreY = 0.84 - uv.x * 0.36 + coveCurve;
  return (uv.y - shoreY) * viewCss.y;
}

// Organic beach contour undulation
float evalShoreWarp(vec2 pCss) {
  vec4 n1 = texN(pCss + vec2(uSeed * 11.0, -uSeed * 5.0), 0.00115);
  vec4 n2 = texN(pCss + vec2(-uSeed * 7.0, uSeed * 13.0), 0.0036);
  float amp = 1.0 + uEdge * 0.020;
  return ((n1.r - 0.5) * 28.0 + (n2.g - 0.5) * 11.5) * amp;
}

// Seamless warm golden watercolor sand surface
vec3 sampleSandArt(vec2 pCss) {
  vec2 uv1 = pCss / 660.0;
  vec2 rP  = vec2(pCss.x * 0.866 - pCss.y * 0.500, pCss.x * 0.500 + pCss.y * 0.866);
  vec2 uv2 = (rP + vec2(211.0, -137.0)) / 980.0;
  vec3 s1  = texture(uSandTex, uv1).rgb;
  vec3 s2  = texture(uSandTex, uv2).rgb;
  float w  = smoothstep(0.25, 0.75, texN(pCss + vec2(uSeed * 7.0), 0.0012).r);
  return mix(s1, s2, w * 0.55 + 0.22);
}

// Subtle wet-on-wet watercolor ocean pigment undertone (kept gentle so liquid optics stay crystal clear!)
vec3 sampleSeaUndertone(vec2 pCss, vec2 fDisp, float t) {
  vec2 p1 = pCss + fDisp * 16.0 + SWELL_DIR * (t * 7.5);
  vec3 w1 = texture(uSeaTex, p1 / 620.0).rgb;
  vec2 rP = vec2(pCss.x * 0.540 - pCss.y * 0.841, pCss.x * 0.841 + pCss.y * 0.540);
  vec2 p2 = rP - fDisp * 18.0 + vec2(-t * 4.5, t * 6.0);
  vec3 w2 = texture(uSeaTex, (p2 + vec2(173.0, -219.0)) / 860.0).rgb;
  return mix(w1, w2, 0.48);
}

// Smooth organic fluid shear advection (returns vec3(dispX, dispY, swell))
vec3 evalOceanFluid(vec2 pCss, float t) {
  vec2 f1 = texN(pCss + SWELL_DIR * (t * 13.0), 0.0022).rg - 0.5;
  vec2 f2 = texN(pCss * 1.45 - SWELL_PRP * (t * 8.5) + f1 * 40.0, 0.0050).rg - 0.5;
  vec2 f3 = texN(pCss * 2.15 + SWELL_DIR * (t * 11.0), 0.0092).rg - 0.5;
  vec2 disp = f1 * 1.15 + f2 * 0.72 + f3 * 0.34;
  float swell = clamp((f1.y + f2.x) * 1.35 + f3.y * 0.52, -1.0, 1.0);
  return vec3(disp, swell);
}

// 6-octave directional liquid ocean wave heightfield (JONSWAP angular spread -> zero repetitive stripes!)
float evalLiquidWaveHeight(vec2 pCss, float t) {
  float wNoise = (texN(pCss + vec2(t * 6.0, -t * 4.5), 0.0020).r - 0.5) * 2.35;
  float h = 0.0;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.38, 0.925)) * 0.031 - t * 1.05 + wNoise * 0.75), 1.48) * 0.30;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.56, 0.828)) * 0.048 - t * 1.40 + wNoise * 0.95), 1.45) * 0.22;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.16, 0.987)) * 0.072 - t * 1.80 + wNoise * 1.15), 1.42) * 0.16;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.70, 0.714)) * 0.112 - t * 2.25 + wNoise * 1.35), 1.40) * 0.11;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2(-0.08, 0.997)) * 0.172 - t * 2.75 + wNoise * 1.55), 1.38) * 0.075;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.48, 0.877)) * 0.265 - t * 3.30 + wNoise * 1.80), 1.35) * 0.048;
  // Fine capillary micro-ripples for realistic liquid shimmer
  h += texN(pCss + SWELL_DIR * (t * 18.0), 0.022).b * 0.065;
  return h;
}

// Smooth multi-wave optical sunlight caustics over shallow seabed sand (ZERO polygonal Voronoi grid!)
float evalSmoothCaustics(vec2 pCss, vec2 refrDisp, float t, vec4 nMid) {
  vec2 q = pCss + refrDisp * 28.0;
  float cA = sin(q.x * 0.082 + q.y * 0.056 - t * 1.35 + nMid.r * 4.4);
  float cB = sin(-q.x * 0.060 + q.y * 0.094 + t * 1.08 + nMid.g * 4.4);
  float cC = sin(q.x * 0.044 - q.y * 0.078 - t * 0.88 + nMid.b * 3.8);
  float net = clamp((cA * cB) * 0.5 + 0.5, 0.0, 1.0);
  float net2 = clamp((cB * cC) * 0.5 + 0.5, 0.0, 1.0);
  return pow(net, 3.2) * 0.72 + pow(net2, 3.6) * 0.42;
}

// Vertically-mirrored 3D Astronomical Moon Reflection on open deep ocean (zero circular halo rings!)
void applySeaMoonReflection(
  inout vec3 seaCol,
  vec2 pCss,
  vec2 fDisp,
  float swell,
  float depth,
  float t,
  float night,
  float phase
) {
  if (night < 0.01 || uMoonPos.z < 4.0) return;
  float waterVis = smoothstep(28.0, 95.0, depth);
  if (waterVis < 0.004) return;

  float mRad = uMoonPos.z;
  float waveSlopeX = sin(pCss.y * 0.20 - t * 2.25 + fDisp.y * 5.2) * 3.2 + fDisp.x * 5.8;
  float waveSlopeY = cos(pCss.x * 0.16 + t * 1.75 + fDisp.x * 4.5) * 1.9 + fDisp.y * 3.4;
  vec2 mp = (pCss - uMoonPos.xy) + vec2(waveSlopeX, waveSlopeY);
  float dO = length(mp) - mRad;

  float moonTheta = phase * TAU;
  float illumFrac = 0.5 - 0.5 * cos(moonTheta);
  float phaseGlow = mix(0.24, 1.0, pow(max(0.0001, illumFrac), 0.62));

  vec2 incDir  = normalize(-LIGHT);
  vec2 incPerp = vec2(-incDir.y, incDir.x);
  vec2 trackRel = pCss - uMoonPos.xy;
  float trackAlong = dot(trackRel, incDir);
  float trackCross = abs(dot(trackRel, incPerp) + waveSlopeX * 1.25);
  float trackSpread = mRad * (0.68 + smoothstep(0.0, 230.0, max(0.0, trackAlong)) * 1.12);
  float trackEnv = exp(-pow(trackCross / max(1.0, trackSpread), 2.0))
                 * smoothstep(-mRad * 0.65, mRad * 0.65, trackAlong)
                 * exp(-max(0.0, trackAlong) / 225.0);
  float crestSpark = pow(0.5 + 0.5 * sin(dot(pCss, incDir) * 0.34 - t * 2.5 + fDisp.x * 6.2 + swell * 2.0), 4.0);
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

    float waveSlice = 0.76 + 0.24 * sin(pCss.y * 0.46 - t * 2.75 + fDisp.y * 5.5);
    float fresnelWater = mix(0.68, 0.84, waveSlice);
    seaCol = mix(seaCol, moonCol * (0.88 + 0.14 * waveSlice), disc * night * waterVis * fresnelWater);
  }
}

void main() {
  vec2 viewCss = uRes / max(0.5, uDpr);
  vec2 pCss = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / max(0.5, uDpr);
  vec2 screenUv = pCss / max(vec2(1.0), viewCss);

  // Mood-graded physical tropical palette
  vec3 seaDeep  = mix(mix(D_SEA_DEEP,  S_SEA_DEEP,  uSunset), N_SEA_DEEP,  uNight);
  vec3 seaCerul = mix(mix(D_SEA_CERUL, S_SEA_CERUL, uSunset), N_SEA_CERUL, uNight);
  vec3 seaTurq  = mix(mix(D_SEA_TURQ,  S_SEA_TURQ,  uSunset), N_SEA_TURQ,  uNight);
  vec3 sandDry  = mix(mix(D_SAND_DRY,  S_SAND_DRY,  uSunset), N_SAND_DRY,  uNight);
  vec3 sandWet  = mix(mix(D_SAND_WET,  S_SAND_WET,  uSunset), N_SAND_WET,  uNight);
  vec3 skyRef   = mix(mix(D_SKY_REF,   S_SKY_REF,   uSunset), N_SKY_REF,   uNight);
  vec3 foamCol  = mix(mix(D_FOAM,      S_FOAM,      uSunset), N_FOAM,      uNight);

  vec4 nMacro = texN(pCss + vec2(uSeed * 17.0), 0.00125);
  vec4 nMid   = texN(pCss + vec2(-uSeed * 9.0, uSeed * 13.0), 0.0042);
  vec4 nFine  = texN(pCss + vec2(41.3, 17.9), 0.0125);
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nGrain = texN(pCss + vec2(19.7, 53.1), 0.068);
  float paperTooth = (nPaper.b - 0.5) * 0.65 + (nGrain.b - 0.5) * 0.35;

  // Unified coastline SDF: smooth liquid union of natural diagonal cove + adaptive desktop icon lagoons
  float baySdf = evalNaturalBaySdf(pCss, viewCss);
  float rawSdf = baySdf;
  if (uAdaptive >= 0.5) {
    float iconSdf = sampleField(pCss);
    rawSdf = smin(iconSdf, baySdf, 48.0);
  }
  float shoreWarp = evalShoreWarp(pCss);
  float sShore = rawSdf + shoreWarp;

  // Organic ocean fluid drift + true 6-octave directional liquid surface normal
  vec3 fluid = evalOceanFluid(pCss, uWaveTime);
  vec2 fDisp = fluid.xy;
  float swell = fluid.z;

  float h0 = evalLiquidWaveHeight(pCss, uWaveTime);
  float hx = evalLiquidWaveHeight(pCss + vec2(3.5, 0.0), uWaveTime) - h0;
  float hy = evalLiquidWaveHeight(pCss + vec2(0.0, 3.5), uWaveTime) - h0;
  vec3 waterN = normalize(vec3(-hx * 2.35, -hy * 2.35, 1.0));

  // ---- 1. ONE Unified Synchronized 3-Wave Coastal Engine (Approach -> Shoal -> Break -> Swash -> Dry) ----
  // Every wave crest continuously marches from deep sea (-270px) -> beach (0) -> swash peak (+38px) -> backwash (-10px)!
  float alongOff = (nMacro.g - 0.5) * 0.34 + (nMid.r - 0.5) * 0.11 + dot(pCss, SWELL_PRP) * 0.00038;
  float ragged   = (nMid.b - 0.5) * 19.0 + (nFine.r - 0.5) * 10.5 + (nPaper.g - 0.5) * 5.0;

  float maxSwashReach = -22.0;
  float wetMemory     = 0.0;
  float foamCrest     = 0.0;
  float foamWake      = 0.0;
  float curlShadow    = 0.0;
  float waveRidgeLift = 0.0;
  float biolumCrest   = 0.0;

  for (int k = 0; k < 3; k++) {
    float age = fract(uWaveTime / 8.4 + float(k) / 3.0 + alongOff);

    // Continuous smooth crest position cS(age): zero teleports, zero disappearing rings!
    float cS;
    if (age < 0.60) {
      float uApp = age / 0.60;
      cS = -270.0 * pow(1.0 - uApp, 1.62);
    } else if (age < 0.78) {
      float uRun = (age - 0.60) / 0.18;
      cS = 38.0 * sin(uRun * PI * 0.5);
    } else {
      float uRet = (age - 0.78) / 0.22;
      cS = 38.0 * cos(uRet * PI * 0.5) - 10.0 * smoothstep(0.55, 1.0, uRet);
    }

    // Active swash water edge surges smoothly up onto the sand with this exact wave!
    float swashGain = smoothstep(0.52, 0.60, age);
    float swashCand = mix(-22.0, cS + ragged * 0.42, swashGain);
    maxSwashReach = max(maxSwashReach, swashCand);

    // Smooth zero-jump wet sand memory (rises seamlessly with cS up to peak +40px, then dries slowly during backwash!)
    float wetRise  = smoothstep(0.56, 0.78, age);
    float wetDry   = 1.0 - smoothstep(0.76, 1.00, age);
    float wetEdge  = mix(-12.0, 41.0, wetRise) + ragged * 0.34;
    float wetLocal = (1.0 - smoothstep(wetEdge - 10.0, wetEdge + 9.0, sShore)) * wetRise * (0.35 + 0.65 * wetDry);
    wetMemory = max(wetMemory, wetLocal);

    // Signed distance behind this wave's organic ragged crest (positive = behind crest toward sea)
    float edgeJit    = ragged * (0.42 + 0.48 * smoothstep(-145.0, -18.0, cS));
    float distBehind = (cS + edgeJit) - sShore;

    // Breaking intensity rises smoothly as the wave enters shallow water and softens on late backwash
    float brk = smoothstep(-168.0, -56.0, cS) * (1.0 - smoothstep(0.84, 0.995, age));

    // Physical 3D elevation bump on approaching wave crest (catches real directional sunlight!)
    float ridgeEnv = exp(-pow((distBehind - 6.0) / 14.0, 2.0)) * smoothstep(-245.0, -90.0, cS) * (1.0 - smoothstep(0.62, 0.76, age));
    waveRidgeLift = max(waveRidgeLift, ridgeEnv);

    // Subtle shaded underside directly ahead of the curling wave crest
    float cSh = exp(-pow((distBehind + 5.5) / 5.2, 2.0)) * brk * (1.0 - smoothstep(0.60, 0.72, age));
    curlShadow = max(curlShadow, cSh);

    // Crisp irregular frothy leading curl (thins gently into a delicate white lip during beach swash!)
    float lipW   = mix(10.5, 5.2, smoothstep(0.58, 0.68, age));
    float cFront = exp(-pow((distBehind - lipW * 0.44) / (lipW * 0.58), 2.0)) * brk;

    // Aerated turbulent wake trailing behind this breaking crest
    float tailLen = mix(76.0, 44.0, smoothstep(0.60, 0.80, age));
    float cTail   = smoothstep(0.0, 9.0, distBehind) * (1.0 - smoothstep(10.0, tailLen, distBehind)) * brk;

    foamCrest   = max(foamCrest, cFront);
    foamWake    = max(foamWake,  cTail);
    biolumCrest = max(biolumCrest, cFront * (0.85 + 0.35 * smoothstep(0.55, 0.72, age)));
  }

  // ---- 2. Hand-Painted Golden Beach Sand (Wind Ripples + Reflective Wet Sand + 3px Swash Lip Shadow!) ----
  float waterDepth = maxSwashReach - sShore;
  float posDepth   = max(0.0, waterDepth);
  float waterMask  = smoothstep(-1.2, 2.1, waterDepth);

  // Wave-refracted sand coordinates visible beneath shallow crystal water
  float refractAmt = smoothstep(0.0, 24.0, posDepth) * (1.0 - smoothstep(90.0, 185.0, posDepth));
  vec2 sandUvPos = pCss + waterN.xy * 26.0 * refractAmt;

  vec3 rawSand = sampleSandArt(sandUvPos);
  vec3 sandArt = sandDry * clamp(rawSand / vec3(0.955, 0.915, 0.795), 0.78, 1.18);

  // Subtle wind-sculpted dry sand ripples lit softly along LIGHT
  float sAlong = dot(pCss, vec2(0.55, 0.835));
  float sCross = dot(pCss, vec2(-0.835, 0.55));
  float sRip0  = texN(vec2(sAlong * 0.0072, sCross * 0.0022), 1.0).r;
  float sRipL  = texN(vec2((sAlong + dot(LIGHT, vec2(0.55, 0.835)) * 8.0) * 0.0072, sCross * 0.0022), 1.0).r;
  float sandRelief = clamp((sRip0 - sRipL) * 3.6, -1.0, 1.0) * smoothstep(28.0, 95.0, sShore);
  sandArt *= 1.0 + sandRelief * 0.042 + (nGrain.r - 0.5) * 0.024;

  // Damp darkened wet sand + delicate cool sky-mirror sheen behind retreating wave
  vec3 dampSand = mix(sandArt * 0.72, sandWet, 0.56);
  vec3 beachCol = mix(sandArt, dampSand, wetMemory * 0.92);
  beachCol = mix(beachCol, skyRef, wetMemory * mix(0.18, 0.12, uNight));

  // Crisp 3px dark refraction contact shadow cast by the advancing thin water edge directly onto wet sand!
  float lipShadow = exp(-pow((waterDepth + 2.4) / 2.9, 2.0)) * smoothstep(-8.0, -0.1, waterDepth);
  beachCol *= 1.0 - lipShadow * mix(0.24, 0.15, uNight);

  // ---- 3. Physical Beer-Lambert Tropical Ocean + Refracted Seabed + Submerged Sea Turtles ----
  // Red absorbs fastest (~38px -> golden sand turns crystal aqua), Green (~116px -> luminous cerulean),
  // Blue penetrates deepest (~260px -> velvety deep sapphire-cobalt!)
  vec3 transmittance = exp(-posDepth * vec3(0.026, 0.0086, 0.0038));

  // Scattered water volume color + gentle organic bathymetry variation (shoals & deeper trenches)
  vec3 volCol = mix(seaTurq, seaCerul, smoothstep(22.0, 132.0, posDepth));
  volCol = mix(volCol, seaDeep, smoothstep(118.0, 295.0, posDepth));
  volCol *= 0.90 + 0.18 * nMacro.r;

  // Gentle 14% hand-painted watercolor ocean undertone (adds organic painterly warmth without muddy blotches!)
  vec3 seaPaint = sampleSeaUndertone(pCss, fDisp, uWaveTime);
  vec3 seaPaintGraded = mix(
    mix(seaPaint, seaPaint * vec3(1.10, 0.78, 0.86) + vec3(0.05, 0.02, 0.04), uSunset * 0.80),
    seaPaint * vec3(0.20, 0.34, 0.54) + vec3(0.006, 0.018, 0.056),
    uNight * 0.88
  );
  volCol = mix(volCol, seaPaintGraded, smoothstep(45.0, 180.0, posDepth) * 0.16);

  // Refracted golden seabed sand + smooth sunlit multi-wave caustics!
  vec3 seabedCol = dampSand;
  float caustZone = smoothstep(4.0, 24.0, posDepth) * (1.0 - smoothstep(82.0, 172.0, posDepth));
  float caust = 0.0;
  if (caustZone > 0.005) {
    caust = evalSmoothCaustics(pCss, waterN.xy, uWaveTime, nMid);
    vec3 caustTint = mix(mix(vec3(0.94, 1.00, 0.95), vec3(1.00, 0.84, 0.68), uSunset), vec3(0.38, 0.72, 0.90), uNight);
    seabedCol += caustTint * caust * caustZone * mix(0.30, 0.09, uNight);
  }

  // Composite SUBMERGED Sea Turtles (+ soft seabed shadow) UNDER the clear water & caustics!
  vec4 underSample = texture(uUnderTex, screenUv + waterN.xy * 0.0042);
  if (underSample.a > 0.004 && posDepth > 6.0) {
    vec3 uCol = clamp(underSample.rgb / underSample.a, 0.0, 1.0);
    uCol += vec3(0.75, 0.98, 0.92) * caust * caustZone * mix(0.22, 0.06, uNight);
    uCol = mix(uCol, uCol * vec3(1.02, 0.84, 0.78), uSunset * 0.68);
    uCol = mix(uCol, uCol * vec3(0.30, 0.48, 0.65), uNight * 0.82);
    float turtleVis = smoothstep(8.0, 24.0, posDepth) * (1.0 - smoothstep(185.0, 310.0, posDepth) * 0.52);
    seabedCol = mix(seabedCol, uCol, underSample.a * turtleVis * 0.92);
  }

  // True physical Beer-Lambert combination: refracted seabed transmitted through clear turquoise-sapphire volume
  vec3 seaCol = seabedCol * transmittance + volCol * (1.0 - transmittance);

  // Silky 3D directional lighting + Fresnel sky sheen + delicate sunlit ripple glints!
  vec3 sunDir = normalize(vec3(-0.46, -0.58, 0.67));
  vec3 halfV  = normalize(sunDir + vec3(0.0, 0.0, 1.0));
  float ndotl = clamp(dot(waterN, sunDir), 0.0, 1.0);
  float ndoth = clamp(dot(waterN, halfV), 0.0, 1.0);
  float swellMask = smoothstep(8.0, 62.0, posDepth);

  // Natural crest-to-trough liquid relief + subtle approaching breaking-wave ridge highlight
  seaCol *= 0.84 + (0.28 * ndotl + 0.10 * waveRidgeLift) * swellMask + (1.0 - swellMask) * 0.16;

  // Delicate liquid sky-sheen & pinpoint sunlight sparkle on ocean micro-ripples (never harsh oily CGI!)
  float skySpec = pow(ndoth, 24.0) * 0.24 + pow(ndoth, 115.0) * 0.42;
  vec3 glintCol = mix(mix(vec3(0.86, 0.97, 1.00), vec3(1.00, 0.82, 0.68), uSunset), vec3(0.62, 0.80, 0.96), uNight);
  seaCol += glintCol * skySpec * swellMask * mix(1.0, 0.36, uNight);

  // Subtle dark trough shadow right in front of curling breaking waves
  seaCol *= 1.0 - curlShadow * uWaveAmp * 0.25;

  // Reflected 3D Astronomical Moon Disc & silver glitter corridor on open deep sea (Night)
  applySeaMoonReflection(seaCol, pCss, fDisp, swell, posDepth, uWaveTime, uNight, uMoonPhase);

  // ---- 4. Organic Rounded Bubbly Seafoam & Translucent Aerated Milky Wake (ZERO Voronoi Polygons!) ----
  float totalFoam = 0.0;
  float biolumEnergy = 0.0;

  if (uWaveAmp > 0.01 && waterDepth > -3.0 && (foamCrest > 0.008 || foamWake > 0.008)) {
    // Fluid-advected multi-scale organic bubble pores (rounded clear water pools inside soft frothy foam!)
    vec2 fShift = fDisp * 18.0 + waterN.xy * 20.0 + SWELL_DIR * (uWaveTime * 7.5);
    float q1 = texN(pCss + fShift + nMid.rg * 24.0, 0.0155).r;
    float q2 = texN(pCss - fShift * 0.7 + nFine.rg * 14.0, 0.0340).g;
    float q3 = texN(pCss + nMid.bg * 10.0, 0.0680).b;

    // Rounded lacy bubble webbing (open rounded blue-water holes where q1 is high!)
    float lace = smoothstep(0.24, 0.62, (1.0 - q1) + (foamWake - 0.5) * 0.46)
               * smoothstep(0.20, 0.72, q2 + 0.30);
    lace = clamp(lace * (0.72 + 0.28 * q3), 0.0, 1.0);

    // Translucent milky aerated sub-surface turquoise-white bubble cloud trailing behind the breaker!
    float aerated = foamWake * (0.34 + 0.38 * (1.0 - q1)) * smoothstep(2.0, 18.0, posDepth) * uWaveAmp;
    vec3 milkTint = mix(mix(vec3(0.74, 0.94, 0.96), vec3(0.92, 0.80, 0.76), uSunset), vec3(0.24, 0.48, 0.62), uNight);
    seaCol = mix(seaCol, milkTint, aerated * 0.52);

    // Combine crisp frothy breaking lip + delicate rounded organic foam webbing!
    float rawFoam = max(foamCrest * (0.76 + 0.24 * q3), foamWake * lace * 0.94);
    totalFoam = clamp(rawFoam * uWaveAmp, 0.0, 1.0);
    totalFoam *= 0.90 + 0.10 * nPaper.r;

    // Bioluminescent plankton agitation peaks sharply along turbulent breaking lips & frothy bubble webs!
    biolumEnergy = clamp((biolumCrest * 1.15 + foamWake * lace * 0.85) * uWaveAmp, 0.0, 1.0);
  }

  // Seamless beach-to-ocean blend
  vec3 col = mix(beachCol, seaCol, waterMask);

  // Composite airy frothy white seafoam cleanly over water & swash zone
  if (totalFoam > 0.005) {
    vec3 litFoam = foamCol * (1.0 + paperTooth * 0.028);
    col = mix(col, litFoam, smoothstep(0.05, 0.88, totalFoam) * mix(0.94, 0.82, uNight));
  }

  // Nighttime Bioluminescent Plankton Glow strictly on breaking crests & frothy bubble edges!
  if (uNight > 0.01 && uBiolum > 0.01 && biolumEnergy > 0.01) {
    float bioShimmer = 0.72 + 0.28 * texN(pCss + vec2(uWaveTime * 14.0, -uWaveTime * 10.0), 0.0085).r;
    vec3 bioCore = vec3(0.20, 0.94, 1.00);
    vec3 bioHalo = vec3(0.05, 0.56, 0.96);
    vec3 bioCol  = mix(bioHalo, bioCore, smoothstep(0.24, 0.84, biolumEnergy));
    col += bioCol * pow(biolumEnergy, 1.22) * bioShimmer * uNight * uBiolum * 0.74;
  }

  // ---- 5. Hand-Painted Surface Actors (Floating Surfboards, Foam Wakes & Dry-Sand Starfish) ----
  vec4 surfSample = texture(uSurfaceTex, screenUv);
  if (surfSample.a > 0.004) {
    vec3 aCol = clamp(surfSample.rgb / surfSample.a, 0.0, 1.0);
    vec3 sunsetAct = aCol * vec3(1.03, 0.85, 0.78) + vec3(0.05, 0.015, 0.01) * (1.0 - aCol.b);
    vec3 nightAct  = aCol * vec3(0.38, 0.52, 0.70);
    float isWake = smoothstep(0.84, 0.96, min(aCol.r, min(aCol.g, aCol.b))) * smoothstep(2.0, 20.0, posDepth);
    nightAct += vec3(0.16, 0.86, 1.00) * isWake * uBiolum * 0.55;
    aCol = mix(mix(aCol, sunsetAct, uSunset * 0.84), nightAct, uNight * 0.88);
    aCol *= 1.0 + paperTooth * 0.022;
    col = mix(col, aCol, surfSample.a);
  }

  // Delicate unified cold-press watercolor paper tooth finish
  col *= 1.0 + paperTooth * 0.018;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
