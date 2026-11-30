/**
 * Summer Surf Cove WebGL2 Shader — Real-World 2-Meter Overhead Shallow Beach Physics
 * Physically grounded at camera altitude h = 2.0 m looking straight down (~3.0 m x 1.7 m FOV):
 *   1. True shallow-water Beer-Lambert clarity (5-25 cm depth): crystal-clear glass aquamarine
 *      revealing wave-formed seabed sand ripples, submerged seashells, smooth beach pebbles,
 *      and Snell's Law surface-ripple refraction (n = 1.333) gently bending the seabed as waves pass!
 *   2. Focal-length-accurate sunlight caustics: sharpest & brightest at 5-20 cm focal depth,
 *      fading naturally to zero at 0 cm shoreline and softening in deeper turquoise water.
 *   3. Unified 2-wave continuous coastal swash bore (T = 9.0 s): gentle shallow wave glides in,
 *      builds a crisp bubbly white foam rim, surges onto warm golden sand, pauses at v = 0,
 *      and recedes as a mirror-thin glassy sheet with trailing fine bubbles.
 *   4. True 2-stage wet quartz sand optics: fast surface-film sky reflection drains first (~2 s),
 *      while pore-filled darkened damp sand dries slowly (~6.5 s), plus a sharp 3 px refraction
 *      contact shadow cast directly ahead of the advancing clear water tongue!
 *   5. Swash-zone shells get realistically darkened/wetted and washed over by translucent water
 *      & lacy foam whenever a wave reaches them. Zero boats/surfboards!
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
const vec2 SWELL_DIR = vec2(0.38, 0.925);   // Gentle shallow waves gliding from upper-left toward sand
const vec2 SWELL_PRP = vec2(-0.925, 0.38);
const float PI       = 3.14159265;
const float TAU      = 6.28318530;

// 2-Meter Shallow Tropical Shoreline Palette (Day — clear aquamarine shallows -> deep cerulean icon pools)
const vec3 D_SEA_DEEP   = vec3(0.055, 0.275, 0.495);
const vec3 D_SEA_CERUL  = vec3(0.088, 0.545, 0.745);
const vec3 D_SEA_TURQ   = vec3(0.285, 0.815, 0.825);
const vec3 D_SAND_DRY   = vec3(0.954, 0.912, 0.798);
const vec3 D_SAND_WET   = vec3(0.655, 0.582, 0.448);
const vec3 D_SKY_REF    = vec3(0.795, 0.925, 0.985);
const vec3 D_FOAM       = vec3(0.990, 0.995, 0.992);

// Golden Coral Sunset Palette
const vec3 S_SEA_DEEP   = vec3(0.075, 0.145, 0.335);
const vec3 S_SEA_CERUL  = vec3(0.235, 0.365, 0.575);
const vec3 S_SEA_TURQ   = vec3(0.585, 0.565, 0.625);
const vec3 S_SAND_DRY   = vec3(0.945, 0.795, 0.682);
const vec3 S_SAND_WET   = vec3(0.585, 0.448, 0.405);
const vec3 S_SKY_REF    = vec3(0.988, 0.775, 0.655);
const vec3 S_FOAM       = vec3(0.996, 0.902, 0.825);

// Moonlit Bioluminescent Night Palette
const vec3 N_SEA_DEEP   = vec3(0.015, 0.048, 0.132);
const vec3 N_SEA_CERUL  = vec3(0.032, 0.135, 0.272);
const vec3 N_SEA_TURQ   = vec3(0.078, 0.268, 0.382);
const vec3 N_SAND_DRY   = vec3(0.352, 0.405, 0.485);
const vec3 N_SAND_WET   = vec3(0.182, 0.242, 0.332);
const vec3 N_SKY_REF    = vec3(0.255, 0.398, 0.578);
const vec3 N_FOAM       = vec3(0.745, 0.868, 0.955);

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

// Natural sweeping diagonal beach shoreline (matches surf-scene.js 1:1!)
float evalNaturalBaySdf(vec2 pCss, vec2 viewCss) {
  vec2 uv = pCss / max(vec2(1.0), viewCss);
  float coveCurve = sin(uv.x * 3.2 + 0.50) * 0.055 + cos(uv.x * 5.8 - 1.10) * 0.018;
  float shoreY = 0.84 - uv.x * 0.36 + coveCurve;
  return (uv.y - shoreY) * viewCss.y;
}

float evalShoreWarp(vec2 pCss) {
  vec4 n1 = texN(pCss + vec2(uSeed * 11.0, -uSeed * 5.0), 0.00115);
  vec4 n2 = texN(pCss + vec2(-uSeed * 7.0, uSeed * 13.0), 0.0036);
  float amp = 1.0 + uEdge * 0.020;
  return ((n1.r - 0.5) * 26.0 + (n2.g - 0.5) * 11.0) * amp;
}

// Seamless warm golden quartz beach sand with micro-grain tooth
vec3 sampleSandArt(vec2 pCss) {
  vec2 uv1 = pCss / 580.0;
  vec2 rP  = vec2(pCss.x * 0.866 - pCss.y * 0.500, pCss.x * 0.500 + pCss.y * 0.866);
  vec2 uv2 = (rP + vec2(211.0, -137.0)) / 880.0;
  vec3 s1  = texture(uSandTex, uv1).rgb;
  vec3 s2  = texture(uSandTex, uv2).rgb;
  float w  = smoothstep(0.25, 0.75, texN(pCss + vec2(uSeed * 7.0), 0.0013).r);
  return mix(s1, s2, w * 0.55 + 0.22);
}

// Delicate wet-on-wet watercolor ocean undertone for deeper cerulean lagoon areas
vec3 sampleSeaUndertone(vec2 pCss, vec2 fDisp, float t) {
  vec2 p1 = pCss + fDisp * 14.0 + SWELL_DIR * (t * 6.5);
  vec3 w1 = texture(uSeaTex, p1 / 620.0).rgb;
  vec2 rP = vec2(pCss.x * 0.540 - pCss.y * 0.841, pCss.x * 0.841 + pCss.y * 0.540);
  vec2 p2 = rP - fDisp * 16.0 + vec2(-t * 4.2, t * 5.5);
  vec3 w2 = texture(uSeaTex, (p2 + vec2(173.0, -219.0)) / 860.0).rgb;
  return mix(w1, w2, 0.48);
}

vec3 evalOceanFluid(vec2 pCss, float t) {
  vec2 f1 = texN(pCss + SWELL_DIR * (t * 11.0), 0.0024).rg - 0.5;
  vec2 f2 = texN(pCss * 1.45 - SWELL_PRP * (t * 7.5) + f1 * 38.0, 0.0052).rg - 0.5;
  vec2 f3 = texN(pCss * 2.15 + SWELL_DIR * (t * 9.5), 0.0094).rg - 0.5;
  vec2 disp = f1 * 1.10 + f2 * 0.70 + f3 * 0.34;
  float swell = clamp((f1.y + f2.x) * 1.32 + f3.y * 0.50, -1.0, 1.0);
  return vec3(disp, swell);
}

// 2-meter-scale shallow capillary & wind-ripple surface elevation (wavelengths 15cm down to 2cm!)
float evalShallowRippleHeight(vec2 pCss, float t) {
  float wNoise = (texN(pCss + vec2(t * 5.5, -t * 4.0), 0.0022).r - 0.5) * 2.2;
  float h = 0.0;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.38, 0.925)) * 0.036 - t * 1.15 + wNoise * 0.72), 1.42) * 0.26;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.58, 0.815)) * 0.056 - t * 1.52 + wNoise * 0.92), 1.40) * 0.21;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.14, 0.990)) * 0.088 - t * 1.95 + wNoise * 1.12), 1.38) * 0.16;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2( 0.72, 0.694)) * 0.135 - t * 2.45 + wNoise * 1.35), 1.36) * 0.11;
  h += pow(0.5 + 0.5 * sin(dot(pCss, vec2(-0.10, 0.995)) * 0.205 - t * 3.00 + wNoise * 1.60), 1.34) * 0.075;
  // Fine shimmering wind capillary ripples (~3-5cm)
  h += texN(pCss + SWELL_DIR * (t * 20.0), 0.026).b * 0.075;
  return h;
}

// Real wave-formed asymmetric sand ripple marks sculpted on the shallow seabed (wavelength ~12cm = ~75px!)
float evalSeabedSandRipples(vec2 pCss) {
  float along = dot(pCss, SWELL_DIR);
  float cross = dot(pCss, SWELL_PRP);
  float meander = (texN(pCss + vec2(uSeed * 9.0), 0.0028).r - 0.5) * 34.0;
  float r0 = sin((along + meander) * 0.084 + sin(cross * 0.015) * 1.1);
  // Subtle secondary cross-ripple irregularity
  float r1 = sin((along * 0.94 + cross * 0.34 + meander * 0.7) * 0.142);
  return r0 * 0.72 + r1 * 0.28;
}

// Physically focal-tuned shallow sunlight caustics (brightest at 5-20 cm depth where capillary ripples focus!)
float evalShallowCaustics(vec2 pCss, vec2 refrDisp, float t, vec4 nMid, float posDepth) {
  vec2 q = pCss + refrDisp * 32.0;
  // Crisp overlapping focal wave interference (tighter ~10-18cm light filaments matching 2m camera altitude!)
  float cA = sin(q.x * 0.095 + q.y * 0.064 - t * 1.55 + nMid.r * 4.6);
  float cB = sin(-q.x * 0.072 + q.y * 0.108 + t * 1.24 + nMid.g * 4.6);
  float cC = sin(q.x * 0.054 - q.y * 0.092 - t * 1.02 + nMid.b * 4.1);
  float net1 = pow(clamp((cA * cB) * 0.5 + 0.5, 0.0, 1.0), 3.6);
  float net2 = pow(clamp((cB * cC) * 0.5 + 0.5, 0.0, 1.0), 4.0);
  // Real focal envelope: ramps from 0 at 0cm waterline, peaks sharply around 20..125px (4..20cm), softens gently deeper
  float focalEnv = smoothstep(4.0, 26.0, posDepth) * (1.0 - smoothstep(125.0, 275.0, posDepth) * 0.72);
  return (net1 * 0.78 + net2 * 0.48) * focalEnv;
}

// Vertically-mirrored 3D Astronomical Moon Reflection on open deeper lagoon water (zero circular halo rings!)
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
  float waterVis = smoothstep(32.0, 105.0, depth);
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

  vec3 seaDeep  = mix(mix(D_SEA_DEEP,  S_SEA_DEEP,  uSunset), N_SEA_DEEP,  uNight);
  vec3 seaCerul = mix(mix(D_SEA_CERUL, S_SEA_CERUL, uSunset), N_SEA_CERUL, uNight);
  vec3 seaTurq  = mix(mix(D_SEA_TURQ,  S_SEA_TURQ,  uSunset), N_SEA_TURQ,  uNight);
  vec3 sandDry  = mix(mix(D_SAND_DRY,  S_SAND_DRY,  uSunset), N_SAND_DRY,  uNight);
  vec3 sandWet  = mix(mix(D_SAND_WET,  S_SAND_WET,  uSunset), N_SAND_WET,  uNight);
  vec3 skyRef   = mix(mix(D_SKY_REF,   S_SKY_REF,   uSunset), N_SKY_REF,   uNight);
  vec3 foamCol  = mix(mix(D_FOAM,      S_FOAM,      uSunset), N_FOAM,      uNight);

  vec4 nMacro = texN(pCss + vec2(uSeed * 17.0), 0.00125);
  vec4 nMid   = texN(pCss + vec2(-uSeed * 9.0, uSeed * 13.0), 0.0042);
  vec4 nFine  = texN(pCss + vec2(41.3, 17.9), 0.0135);
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nGrain = texN(pCss + vec2(19.7, 53.1), 0.068);
  float paperTooth = (nPaper.b - 0.5) * 0.65 + (nGrain.b - 0.5) * 0.35;

  // Unified coastline SDF + icon lagoon boost (keeps white desktop icon labels effortlessly readable!)
  float baySdf = evalNaturalBaySdf(pCss, viewCss);
  float rawSdf = baySdf;
  float iconPoolBoost = 0.0;
  if (uAdaptive >= 0.5) {
    float iconSdf = sampleField(pCss);
    rawSdf = smin(iconSdf, baySdf, 48.0);
    // Gentle lagoon deepening directly beneath desktop icons so white icon labels remain crisp!
    iconPoolBoost = smoothstep(22.0, -55.0, iconSdf);
  }
  float shoreWarp = evalShoreWarp(pCss);
  float sShore = rawSdf + shoreWarp;

  vec3 fluid = evalOceanFluid(pCss, uWaveTime);
  vec2 fDisp = fluid.xy;
  float swell = fluid.z;

  float h0 = evalShallowRippleHeight(pCss, uWaveTime);
  float hx = evalShallowRippleHeight(pCss + vec2(3.2, 0.0), uWaveTime) - h0;
  float hy = evalShallowRippleHeight(pCss + vec2(0.0, 3.2), uWaveTime) - h0;
  vec3 waterN = normalize(vec3(-hx * 2.25, -hy * 2.25, 1.0));

  // ---- 1. Calm 2-Wave Continuous 2m-Scale Swash Bore Engine (T = 9.0 s per wave!) ----
  // Physically realistic at 2m height: 1 calm wave every ~4.5s glides smoothly through shallow water,
  // rolls up onto the sand with fine bubbly foam, pauses softly at v = 0, then drains back down!
  float alongOff = (nMacro.g - 0.5) * 0.30 + (nMid.r - 0.5) * 0.10 + dot(pCss, SWELL_PRP) * 0.00034;
  float ragged   = (nMid.b - 0.5) * 16.0 + (nFine.r - 0.5) * 9.5 + (nPaper.g - 0.5) * 4.5;

  float maxSwashReach = -22.0;
  float wetPoreMem    = 0.0;   // Slow internal pore darkening (~6-7 s drying)
  float wetFilmMem    = 0.0;   // Fast surface water-film mirror sheen (~2 s draining)
  float foamCrest     = 0.0;
  float foamWake      = 0.0;
  float curlShadow    = 0.0;
  float waveRidgeLift = 0.0;
  float biolumCrest   = 0.0;

  for (int k = 0; k < 2; k++) {
    float age = fract(uWaveTime / 9.0 + float(k) * 0.5 + alongOff);

    // Continuous crest travel cS(age): shallow bore (-260px) -> waterline (0) -> runup (+44px) -> backwash (-12px)
    float cS;
    if (age < 0.52) {
      float uApp = age / 0.52;
      cS = -260.0 * pow(1.0 - uApp, 1.58);
    } else if (age < 0.72) {
      float uRun = (age - 0.52) / 0.20;
      // Smooth deceleration to v = 0 at peak swash run-up
      cS = 44.0 * sin(uRun * PI * 0.5);
    } else {
      float uRet = (age - 0.72) / 0.28;
      // Gentle pause at top then smooth gravity-driven sheet backwash!
      cS = 44.0 * cos(uRet * PI * 0.5) - 12.0 * smoothstep(0.62, 1.0, uRet);
    }

    float swashGain = smoothstep(0.44, 0.53, age);
    float swashCand = mix(-22.0, cS + ragged * 0.44, swashGain);
    maxSwashReach = max(maxSwashReach, swashCand);

    // 2-Stage Real Wet-Sand Drainage Physics (ZERO step jumps!)
    float wetRise = smoothstep(0.50, 0.72, age);
    float poreDry = 1.0 - smoothstep(0.72, 1.00, age);
    float filmDry = 1.0 - smoothstep(0.72, 0.88, age);
    float wetEdge = mix(-10.0, 46.0, wetRise) + ragged * 0.36;
    float inWet   = 1.0 - smoothstep(wetEdge - 10.0, wetEdge + 8.0, sShore);
    wetPoreMem = max(wetPoreMem, inWet * wetRise * (0.42 + 0.58 * poreDry));
    wetFilmMem = max(wetFilmMem, inWet * wetRise * filmDry);

    float edgeJit    = ragged * (0.38 + 0.45 * smoothstep(-140.0, -14.0, cS));
    float distBehind = (cS + edgeJit) - sShore;

    // At 2m height, small bore breaks cleanly near shallow water (-120..+44px), fading softly on backwash
    float brk = smoothstep(-145.0, -32.0, cS) * (1.0 - smoothstep(0.82, 0.995, age));

    // Gentle 3D bore-front elevation catching sunlit sky reflection
    float ridgeEnv = exp(-pow((distBehind - 5.0) / 13.0, 2.0)) * smoothstep(-230.0, -60.0, cS) * (1.0 - smoothstep(0.58, 0.74, age));
    waveRidgeLift = max(waveRidgeLift, ridgeEnv);

    // Soft shadow cast ahead of tiny curling bore lip in clear water
    float cSh = exp(-pow((distBehind + 4.8) / 4.6, 2.0)) * brk * (1.0 - smoothstep(0.54, 0.68, age));
    curlShadow = max(curlShadow, cSh);

    // Crisp fine bubbly leading foam edge (~6-11px at 2m close-up scale!)
    float lipW   = mix(9.2, 4.6, smoothstep(0.52, 0.66, age));
    float cFront = exp(-pow((distBehind - lipW * 0.45) / (lipW * 0.56), 2.0)) * brk;

    // Delicate trailing bubble-lace veil behind the leading swash edge
    float tailLen = mix(64.0, 38.0, smoothstep(0.54, 0.78, age));
    float cTail   = smoothstep(0.0, 7.5, distBehind) * (1.0 - smoothstep(8.5, tailLen, distBehind)) * brk;

    foamCrest   = max(foamCrest, cFront);
    foamWake    = max(foamWake,  cTail);
    biolumCrest = max(biolumCrest, cFront * (0.85 + 0.35 * smoothstep(0.48, 0.68, age)));
  }

  // ---- 2. Realistic 2-Meter Quartz Beach Sand (Fine Grain + 2-Stage Wetness + 3px Lip Shadow!) ----
  float waterDepth = maxSwashReach - sShore;
  float posDepth   = max(0.0, waterDepth);
  float waterMask  = smoothstep(-1.1, 1.9, waterDepth);

  // Snell's Law (n = 1.333) refraction displacement scales linearly with water depth!
  float refrStrength = clamp(posDepth * 0.16, 0.0, 30.0) * (1.0 - smoothstep(170.0, 300.0, posDepth) * 0.5);
  vec2 sandRefrPos = pCss + waterN.xy * refrStrength;

  vec3 rawSand = sampleSandArt(sandRefrPos);
  vec3 sandArt = sandDry * clamp(rawSand / vec3(0.955, 0.915, 0.795), 0.78, 1.18);

  // Close-up 2m quartz sand grain & subtle natural mineral specks (matte natural beach sand!)
  float sandMicro = (nGrain.r - 0.5) * 0.042 + (nPaper.g - 0.5) * 0.022;
  sandArt *= 1.0 + sandMicro;

  // Wave-formed seabed sand ripple marks visible right through the crystal-clear shallow water!
  float sbRip0 = evalSeabedSandRipples(sandRefrPos);
  float sbRipL = evalSeabedSandRipples(sandRefrPos + LIGHT * 6.5);
  float sbRelief = clamp((sbRip0 - sbRipL) * 1.15, -1.0, 1.0);
  float sbMask = smoothstep(-4.0, 26.0, posDepth);

  // Dry beach wind-swept gentle contour shading
  float dryRelief = (nMacro.r - 0.5) * 0.045 * smoothstep(20.0, 90.0, sShore);
  sandArt *= 1.0 + dryRelief;

  // Damp saturated wet sand (Stage 2 pore darkening) + glossy wet mirror glaze (Stage 1 surface film!)
  vec3 dampSand = mix(sandArt * 0.70, sandWet, 0.56);
  // Subtle seabed ripple shading sculpted right into the submerged wet sand!
  vec3 submergedSand = dampSand * (1.0 + sbRelief * 0.075 * sbMask);

  vec3 beachCol = mix(sandArt, dampSand, wetPoreMem * 0.92);
  beachCol = mix(beachCol, skyRef, wetFilmMem * mix(0.24, 0.15, uNight));

  // Crisp 3px contact refraction shadow cast onto wet sand directly ahead of the advancing thin water tongue!
  float lipShadow = exp(-pow((waterDepth + 2.3) / 2.8, 2.0)) * smoothstep(-7.5, -0.1, waterDepth);
  beachCol *= 1.0 - lipShadow * mix(0.25, 0.15, uNight);

  // ---- 3. Crystal-Clear 2-Meter Shallow Water Optics + Refracted Seabed Shells & Caustics ----
  // Effective optical depth: crystal-clear in natural 5-25cm shallows, gently deepened beneath desktop icons for contrast!
  float optDepth = posDepth + iconPoolBoost * 155.0;

  // Real physical Beer-Lambert shallow tropical seawater absorption (5-25 cm stays crystal transparent!)
  vec3 transmittance = exp(-optDepth * vec3(0.0155, 0.0052, 0.0024));

  // Scattered water volume color: glass aquamarine -> luminous turquoise -> serene deeper marine blue under icons
  vec3 volCol = mix(seaTurq, seaCerul, smoothstep(45.0, 210.0, optDepth));
  volCol = mix(volCol, seaDeep, smoothstep(185.0, 380.0, optDepth));
  volCol *= 0.92 + 0.16 * nMacro.r;

  // Subtle 12% wet-on-wet watercolor undertone in deeper pools only
  vec3 seaPaint = sampleSeaUndertone(pCss, fDisp, uWaveTime);
  vec3 seaPaintGraded = mix(
    mix(seaPaint, seaPaint * vec3(1.10, 0.78, 0.86) + vec3(0.05, 0.02, 0.04), uSunset * 0.80),
    seaPaint * vec3(0.20, 0.34, 0.54) + vec3(0.006, 0.018, 0.056),
    uNight * 0.88
  );
  volCol = mix(volCol, seaPaintGraded, smoothstep(85.0, 240.0, optDepth) * 0.14);

  // Focal-accurate shallow sunlight caustics dancing crisply over seabed sand ripples & submerged shells!
  float caust = 0.0;
  if (posDepth > 3.0) {
    caust = evalShallowCaustics(pCss, waterN.xy, uWaveTime, nMid, posDepth);
  }
  vec3 caustTint = mix(mix(vec3(0.95, 1.00, 0.94), vec3(1.00, 0.85, 0.68), uSunset), vec3(0.38, 0.72, 0.90), uNight);

  // Build refracted seabed = rippled sand + SUBMERGED seashells, coastal pebbles & sea turtle!
  vec3 seabedCol = submergedSand;
  vec2 underUv = clamp(screenUv + (waterN.xy * refrStrength) / max(vec2(1.0), viewCss), 0.001, 0.999);
  vec4 underSample = texture(uUnderTex, underUv);
  if (underSample.a > 0.004 && posDepth > 2.0) {
    vec3 uCol = clamp(underSample.rgb / underSample.a, 0.0, 1.0);
    // Wet submerged shells & pebbles deepen slightly in saturation & receive mood lighting
    uCol = mix(uCol, uCol * vec3(0.94, 0.92, 0.90), 0.25);
    uCol = mix(uCol, uCol * vec3(1.02, 0.84, 0.78), uSunset * 0.72);
    uCol = mix(uCol, uCol * vec3(0.32, 0.48, 0.66), uNight * 0.85);
    seabedCol = mix(seabedCol, uCol, underSample.a * 0.95);
  }
  // Project crisp refracted sunlight caustics right across BOTH the seabed sand AND the submerged shells/turtle!
  seabedCol += caustTint * caust * mix(0.36, 0.10, uNight) * (1.0 - iconPoolBoost * 0.45);

  // Physical Beer-Lambert crystal transmission + scattered turquoise volume!
  vec3 seaCol = seabedCol * transmittance + volCol * (1.0 - transmittance);

  // Silky 3D surface light reflection + delicate sunlight glints on shallow capillary ripples
  vec3 sunDir = normalize(vec3(-0.46, -0.58, 0.67));
  vec3 halfV  = normalize(sunDir + vec3(0.0, 0.0, 1.0));
  float ndotl = clamp(dot(waterN, sunDir), 0.0, 1.0);
  float ndoth = clamp(dot(waterN, halfV), 0.0, 1.0);
  float ripVis = smoothstep(5.0, 48.0, posDepth);

  seaCol *= 0.88 + (0.22 * ndotl + 0.09 * waveRidgeLift) * ripVis + (1.0 - ripVis) * 0.12;
  float skySpec = pow(ndoth, 28.0) * 0.20 + pow(ndoth, 125.0) * 0.44;
  vec3 glintCol = mix(mix(vec3(0.88, 0.98, 1.00), vec3(1.00, 0.84, 0.70), uSunset), vec3(0.62, 0.80, 0.96), uNight);
  seaCol += glintCol * skySpec * ripVis * mix(1.0, 0.35, uNight);

  // Subtle shadow ahead of curling bore front
  seaCol *= 1.0 - curlShadow * uWaveAmp * 0.20;

  // Reflected 3D Astronomical Moon Disc on deeper open cove water (Night)
  applySeaMoonReflection(seaCol, pCss, fDisp, swell, optDepth, uWaveTime, uNight, uMoonPhase);

  // ---- 4. Dry & Swash-Zone Beach Seashells, Smooth Pebbles & Starfish (Wet & Washed Over by Real Waves!) ----
  // Composite shells BEFORE final water-over-sand & foam so advancing crystal waves genuinely wash OVER shoreline shells!
  vec4 beachShell = texture(uSurfaceTex, screenUv);
  if (beachShell.a > 0.004) {
    vec3 shCol = clamp(beachShell.rgb / beachShell.a, 0.0, 1.0);
    // Shells in the damp swash zone darken slightly & pick up wet-shell specular sheen!
    float shellWet = clamp(max(wetPoreMem, waterMask), 0.0, 1.0);
    shCol = mix(shCol, shCol * vec3(0.82, 0.80, 0.78), shellWet * 0.55);
    shCol += skyRef * wetFilmMem * 0.10;
    shCol = mix(shCol, shCol * vec3(1.03, 0.85, 0.78) + vec3(0.04, 0.012, 0.008) * (1.0 - shCol.b), uSunset * 0.84);
    shCol = mix(shCol, shCol * vec3(0.36, 0.48, 0.64), uNight * 0.88);
    shCol *= 1.0 + paperTooth * 0.022;
    // Blend onto dry/wet beach; if a wave currently covers this shell, blend transparently under the crystal swash sheet!
    beachCol = mix(beachCol, shCol, beachShell.a);
    seaCol   = mix(seaCol, mix(shCol, seaTurq, 0.18 + 0.16 * smoothstep(0.0, 28.0, posDepth)), beachShell.a * smoothstep(32.0, 0.0, posDepth) * 0.86);
  }

  // ---- 5. Fine 2m-Scale Bubbly White Swash Foam & Delicate Backwash Bubbles ----
  float totalFoam = 0.0;
  float biolumEnergy = 0.0;

  if (uWaveAmp > 0.01 && waterDepth > -2.5 && (foamCrest > 0.008 || foamWake > 0.008)) {
    vec2 fShift = fDisp * 15.0 + waterN.xy * 18.0 + SWELL_DIR * (uWaveTime * 6.5);
    float q1 = texN(pCss + fShift + nMid.rg * 20.0, 0.0185).r;
    float q2 = texN(pCss - fShift * 0.7 + nFine.rg * 12.0, 0.0420).g;
    float q3 = texN(pCss + nMid.bg * 9.0, 0.0850).b;

    // Fine realistic close-up bubbly foam pores & delicate trailing bubble strands!
    float lace = smoothstep(0.28, 0.66, (1.0 - q1) + (foamWake - 0.5) * 0.44)
               * smoothstep(0.22, 0.74, q2 + 0.28);
    lace = clamp(lace * (0.68 + 0.32 * q3), 0.0, 1.0);

    // Subtle translucent pale aerated bubble cloud just behind the breaking bore lip
    float aerated = foamWake * (0.28 + 0.36 * (1.0 - q1)) * smoothstep(2.0, 16.0, posDepth) * uWaveAmp;
    vec3 milkTint = mix(mix(vec3(0.78, 0.96, 0.97), vec3(0.94, 0.82, 0.78), uSunset), vec3(0.24, 0.48, 0.62), uNight);
    seaCol = mix(seaCol, milkTint, aerated * 0.44);

    float rawFoam = max(foamCrest * (0.74 + 0.26 * q3), foamWake * lace * 0.90);
    totalFoam = clamp(rawFoam * uWaveAmp, 0.0, 1.0);
    totalFoam *= 0.90 + 0.10 * nPaper.r;

    biolumEnergy = clamp((biolumCrest * 1.15 + foamWake * lace * 0.82) * uWaveAmp, 0.0, 1.0);
  }

  vec3 col = mix(beachCol, seaCol, waterMask);

  // Paint crisp fine bubbly white foam over water & swash edge
  if (totalFoam > 0.005) {
    vec3 litFoam = foamCol * (1.0 + paperTooth * 0.026);
    col = mix(col, litFoam, smoothstep(0.05, 0.88, totalFoam) * mix(0.94, 0.82, uNight));
  }

  // Nighttime Bioluminescent Plankton Glow strictly along active breaking bubble lips!
  if (uNight > 0.01 && uBiolum > 0.01 && biolumEnergy > 0.01) {
    float bioShimmer = 0.72 + 0.28 * texN(pCss + vec2(uWaveTime * 14.0, -uWaveTime * 10.0), 0.0095).r;
    vec3 bioCore = vec3(0.20, 0.94, 1.00);
    vec3 bioHalo = vec3(0.05, 0.56, 0.96);
    vec3 bioCol  = mix(bioHalo, bioCore, smoothstep(0.24, 0.84, biolumEnergy));
    col += bioCol * pow(biolumEnergy, 1.22) * bioShimmer * uNight * uBiolum * 0.72;
  }

  // Subtle unified cold-press watercolor paper tooth finish
  col *= 1.0 + paperTooth * 0.018;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
