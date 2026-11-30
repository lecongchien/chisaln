/**
 * Summer Surf Cove WebGL2 Shader — Hand-Painted Matte Watercolor & Gouache Edition
 * Inspired by overhead tropical surf watercolor art:
 *   1. Seamless adaptive coastline merging desktop icon lagoons smoothly with a natural upper-left
 *      cobalt ocean bay & lower-right warm golden sandy beach (zero sharp corners!).
 *   2. 3-zone Beer-Lambert tropical watercolor sea: deep cobalt-Prussian (crisp icon contrast) ->
 *      electric cerulean surf zone -> translucent crystal turquoise shallows with sunlight caustics
 *      revealing sunlit golden sand underneath.
 *   3. Physically-timed wave swash & receding wet-sand memory (sand darkens when flooded by a wave
 *      and gradually dries back to warm cream gold as the wave retreats).
 *   4. Authentic lacy webbed white gouache breaking waves (cellular foam lace with clear blue holes).
 *   5. Submerged emerald sea turtles composited UNDER turquoise water & breaking lace foam, plus
 *      hand-painted floating surfboards & dry-sand starfish on top.
 *   6. Tropical Day · Golden Coral Sunset · Moonlit Bioluminescent Night (wave-triggered cyan glow
 *      + wave-sliced 3D astronomical Moon reflection, zero circular halo rings).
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

const vec2 LIGHT = vec2(-0.60, -0.80);
const float PI   = 3.14159265;
const float TAU  = 6.28318530;

// Tropical Day Watercolor Reference Palette
const vec3 D_SEA_DEEP    = vec3(0.055, 0.235, 0.485);
const vec3 D_SEA_MID     = vec3(0.055, 0.445, 0.775);
const vec3 D_SEA_SHALLOW = vec3(0.325, 0.815, 0.845);
const vec3 D_SEA_GLASS   = vec3(0.685, 0.925, 0.905);
const vec3 D_SAND_DRY    = vec3(0.968, 0.935, 0.828);
const vec3 D_SAND_WET    = vec3(0.775, 0.710, 0.562);
const vec3 D_FOAM        = vec3(0.992, 0.995, 0.990);

// Golden Coral Sunset Palette
const vec3 S_SEA_DEEP    = vec3(0.085, 0.145, 0.345);
const vec3 S_SEA_MID     = vec3(0.245, 0.345, 0.565);
const vec3 S_SEA_SHALLOW = vec3(0.655, 0.585, 0.625);
const vec3 S_SEA_GLASS   = vec3(0.895, 0.725, 0.655);
const vec3 S_SAND_DRY    = vec3(0.955, 0.812, 0.708);
const vec3 S_SAND_WET    = vec3(0.685, 0.535, 0.485);
const vec3 S_FOAM        = vec3(0.995, 0.905, 0.835);

// Moonlit Bioluminescent Night Palette
const vec3 N_SEA_DEEP    = vec3(0.018, 0.055, 0.145);
const vec3 N_SEA_MID     = vec3(0.035, 0.125, 0.265);
const vec3 N_SEA_SHALLOW = vec3(0.085, 0.265, 0.385);
const vec3 N_SEA_GLASS   = vec3(0.185, 0.365, 0.465);
const vec3 N_SAND_DRY    = vec3(0.365, 0.415, 0.495);
const vec3 N_SAND_WET    = vec3(0.205, 0.265, 0.355);
const vec3 N_FOAM        = vec3(0.745, 0.865, 0.955);

float hash2(vec2 p) {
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

// Natural diagonal tropical coastline SDF (negative = upper-left ocean, positive = lower-right golden sand)
// Mirrors the exact diagonal shoreline composition in surf-scene.js so actors align 1:1!
float evalNaturalBaySdf(vec2 pCss, vec2 viewCss) {
  vec2 uv = pCss / max(vec2(1.0), viewCss);
  // Gentle sweeping tropical cove curve running slightly diagonal from lower-left toward mid-right
  float coveCurve = sin(uv.x * 3.4 + 0.65) * 0.068 + cos(uv.x * 6.2 - 0.9) * 0.024;
  float shoreY = 0.72 - uv.x * 0.14 + coveCurve;
  return (uv.y - shoreY) * viewCss.y;
}

// Organic shoreline noise for natural undulating beach contours
float evalShoreWarp(vec2 pCss) {
  vec4 n1 = texN(pCss + vec2(uSeed * 11.0, -uSeed * 5.0), 0.0012);
  vec4 n2 = texN(pCss + vec2(-uSeed * 7.0, uSeed * 13.0), 0.0036);
  float amp = 1.0 + uEdge * 0.022;
  return ((n1.r - 0.5) * 32.0 + (n2.g - 0.5) * 14.0) * amp;
}

// Seamless non-repeating sampling of hand-painted warm golden watercolor sand
vec3 sampleSandArt(vec2 pCss) {
  vec2 uv1 = pCss / 620.0;
  vec2 rP  = vec2(pCss.x * 0.866 - pCss.y * 0.500, pCss.x * 0.500 + pCss.y * 0.866);
  vec2 uv2 = (rP + vec2(211.0, -137.0)) / 940.0;
  vec3 s1  = texture(uSandTex, uv1).rgb;
  vec3 s2  = texture(uSandTex, uv2).rgb;
  float w  = smoothstep(0.25, 0.75, texN(pCss + vec2(uSeed * 7.0), 0.0013).r);
  return mix(s1, s2, w * 0.55 + 0.22);
}

// Seamless animated wet-on-wet cobalt/cerulean watercolor sea wash
vec3 sampleSeaArt(vec2 pCss, vec2 fDisp, float t) {
  vec2 p1 = pCss + fDisp * 16.0 + vec2(t * 5.2, t * 7.4);
  vec3 w1 = texture(uSeaTex, p1 / 520.0).rgb;
  vec2 rP = vec2(pCss.x * 0.540 - pCss.y * 0.841, pCss.x * 0.841 + pCss.y * 0.540);
  vec2 p2 = rP - fDisp * 20.0 + vec2(-t * 4.8, t * 6.2);
  vec3 w2 = texture(uSeaTex, (p2 + vec2(173.0, -219.0)) / 740.0).rgb;
  float w = smoothstep(0.22, 0.78, texN(pCss + fDisp * 24.0 + vec2(t * 2.2), 0.0020).r);
  return mix(w1, w2, w * 0.56 + 0.20);
}

// Smooth organic fluid drift (returns vec3(dispX, dispY, swell [-1..1]))
vec3 evalOceanFluid(vec2 pCss, float t) {
  vec2 f1 = texN(pCss + vec2(t * 9.0, t * 12.5), 0.0028).rg - 0.5;
  vec2 f2 = texN(pCss * 1.45 + vec2(-t * 7.4, t * 9.8) + f1 * 42.0, 0.0054).rg - 0.5;
  vec2 f3 = texN(pCss * 2.1 + vec2(t * 11.0, -t * 8.0), 0.0096).rg - 0.5;
  vec2 disp = f1 * 1.15 + f2 * 0.75 + f3 * 0.35;
  float swell = clamp((f1.y + f2.x) * 1.4 + f3.y * 0.55, -1.0, 1.0);
  return vec3(disp, swell);
}

// Delicate sunlit underwater caustics shimmering over shallow turquoise sand
float evalCaustics(vec2 pCss, vec2 fDisp, float t) {
  vec2 q1 = pCss * 0.0155 + fDisp * 0.35 + vec2(t * 0.085, t * 0.125);
  vec2 q2 = pCss * 0.0215 - fDisp * 0.30 + vec2(-t * 0.070, t * 0.095);
  float c1 = 1.0 - abs(texN(q1, 1.0).r * 2.0 - 1.0);
  float c2 = 1.0 - abs(texN(q2, 1.0).g * 2.0 - 1.0);
  return pow(clamp(c1 * c2 * 1.35, 0.0, 1.0), 2.6);
}

// Reticulated lacy white gouache seafoam webbing (bubbly cellular lace with open blue water holes!)
float evalFoamLace(vec2 pCss, vec2 fDisp, float t, float stretch) {
  vec2 q = pCss + fDisp * 14.0 + vec2(t * 4.0, t * 6.5);
  float nA = texN(q * vec2(1.0, 1.0 + stretch * 0.35), 0.0145).r;
  float nB = texN(q * 1.85 + vec2(37.2, -51.8), 0.0210).g;
  float nC = texN(q * 3.10 + vec2(-19.4, 28.7), 0.0320).b;
  // Ridged cell boundaries create delicate organic bubbly lace webs!
  float ridgeA = 1.0 - abs(nA * 2.0 - 1.0);
  float ridgeB = 1.0 - abs(nB * 2.0 - 1.0);
  float web    = max(smoothstep(0.62, 0.90, ridgeA), smoothstep(0.68, 0.94, ridgeB) * 0.82);
  float specks = smoothstep(0.76, 0.94, nC) * 0.55;
  return clamp(web + specks, 0.0, 1.0);
}

// Matte white gouache sunlit sea-sparkles scattered lightly across deep cobalt ocean swells
float evalOceanSparkles(vec2 pCss, float t, vec2 fDisp, float depth) {
  float openMask = smoothstep(70.0, 190.0, depth);
  if (openMask < 0.01) return 0.0;
  vec2 p = pCss + fDisp * 8.0 + vec2(t * 2.4, t * 3.8);
  vec2 cell = floor(p / 30.0);
  float r = hash2(cell + uSeed * 4.3);
  if (r < 0.87) return 0.0;
  vec2 off = vec2(hash2(cell + 13.7), hash2(cell + 41.2));
  vec2 gv = fract(p / 30.0) - (0.20 + off * 0.60);
  float d = length(gv * vec2(0.85, 1.35));
  float pulse = pow(0.5 + 0.5 * sin(t * (1.4 + r * 1.8) + r * 52.0), 4.0);
  return (1.0 - smoothstep(0.018, 0.078, d)) * (0.35 + 0.65 * pulse) * openMask;
}

// Vertically-mirrored 3D Astronomical Moon Reflection on open deep cobalt sea (zero circular halo rings!)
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
  float waterVis = smoothstep(26.0, 90.0, depth);
  if (waterVis < 0.004) return;

  float mRad = uMoonPos.z;
  float waveSlopeX = sin(pCss.y * 0.20 - t * 2.25 + fDisp.y * 5.2) * 3.2 + fDisp.x * 5.8;
  float waveSlopeY = cos(pCss.x * 0.16 + t * 1.75 + fDisp.x * 4.5) * 1.9 + fDisp.y * 3.4;
  vec2 mp = (pCss - uMoonPos.xy) + vec2(waveSlopeX, waveSlopeY);
  float dO = length(mp) - mRad;

  float moonTheta = phase * TAU;
  float illumFrac = 0.5 - 0.5 * cos(moonTheta);
  float phaseGlow = mix(0.24, 1.0, pow(max(0.0001, illumFrac), 0.62));

  // Specular wave-glitter corridor strictly along -LIGHT = (+0.60, +0.80)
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

  // Vertically-mirrored wave-sliced 3D lunar disc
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

  // Mood-graded watercolor palette
  vec3 seaDeep    = mix(mix(D_SEA_DEEP,    S_SEA_DEEP,    uSunset), N_SEA_DEEP,    uNight);
  vec3 seaMid     = mix(mix(D_SEA_MID,     S_SEA_MID,     uSunset), N_SEA_MID,     uNight);
  vec3 seaShallow = mix(mix(D_SEA_SHALLOW, S_SEA_SHALLOW, uSunset), N_SEA_SHALLOW, uNight);
  vec3 seaGlass   = mix(mix(D_SEA_GLASS,   S_SEA_GLASS,   uSunset), N_SEA_GLASS,   uNight);
  vec3 sandDry    = mix(mix(D_SAND_DRY,    S_SAND_DRY,    uSunset), N_SAND_DRY,    uNight);
  vec3 sandWet    = mix(mix(D_SAND_WET,    S_SAND_WET,    uSunset), N_SAND_WET,    uNight);
  vec3 foamCol    = mix(mix(D_FOAM,        S_FOAM,        uSunset), N_FOAM,        uNight);

  // Authentic cold-press Arches watercolor paper tooth
  vec4 nMacro = texN(pCss + vec2(uSeed * 17.0), 0.0012);
  vec4 nMid   = texN(pCss + vec2(-uSeed * 9.0, uSeed * 13.0), 0.0044);
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nFine  = texN(pCss + vec2(41.3, 17.9), 0.068);
  float paperTooth = (nPaper.b - 0.5) * 0.65 + (nFine.b - 0.5) * 0.35;

  // Unified coastline SDF: smooth union of natural diagonal cove + adaptive desktop icon lagoons!
  float baySdf = evalNaturalBaySdf(pCss, viewCss);
  float rawSdf = baySdf;
  if (uAdaptive >= 0.5) {
    float iconSdf = sampleField(pCss);
    rawSdf = smin(iconSdf, baySdf, 36.0);
  }
  float shoreWarp = evalShoreWarp(pCss);
  float sShore = rawSdf + shoreWarp;

  // Organic ocean fluid advection
  vec3 fluid = evalOceanFluid(pCss, uWaveTime);
  vec2 fDisp = fluid.xy;
  float swell = fluid.z;

  // ---- 1. Asymmetric Shoreline Swash & Wet-Sand Drying Physics ----
  // Wave surges eagerly up the beach then recedes slowly, leaving damp golden sand that gradually dries!
  float alongPhase = nMacro.g * 2.6 + nMid.r * 1.15;
  float swashT = uWaveTime * 0.72 + alongPhase;
  float swashCycle = fract(swashT / TAU);
  // Smooth asymmetric surge (0..0.34 fast push up beach, 0.34..1.0 slow gravitational backwash!)
  float surgeUp = smoothstep(0.0, 0.32, swashCycle);
  float retreat = 1.0 - smoothstep(0.32, 0.96, swashCycle);
  float swashEnv = surgeUp * retreat;
  float swashReach = mix(-10.0, 28.0, swashEnv) + swell * 4.5;

  // Wetness memory lags behind the retreating wave so recently flooded sand stays richly darkened & dries smoothly
  float wetDecay = 1.0 - smoothstep(0.28, 0.98, swashCycle);
  float wetZoneEdge = mix(10.0, 34.0, pow(max(0.0001, wetDecay), 0.45));
  float wetSandMask = 1.0 - smoothstep(wetZoneEdge - 14.0, wetZoneEdge + 8.0, sShore);

  // ---- 2. Hand-Painted Golden Beach Sand (Dry + Dynamic Wet Swash Zone) ----
  vec3 rawSand = sampleSandArt(pCss);
  // Normalize painted sand to target mood palette while keeping its rich hand-painted granulation
  vec3 sandArt = sandDry * clamp(rawSand / vec3(0.955, 0.915, 0.795), 0.72, 1.24);
  // Subtle dry-sand micro-stipple & sunlit dune swell
  float sandSwell = (nMacro.r - 0.5) * 0.045 + (nFine.r - 0.5) * 0.025;
  sandArt *= 1.0 + sandSwell;
  // Darken flooded/recently-washed sand with rich damp watercolor wash
  vec3 dampSand = mix(sandArt * 0.78, sandWet, 0.52);
  vec3 beachCol = mix(sandArt, dampSand, wetSandMask * 0.88);
  // Delicate subtle sunlit damp sheen right behind the retreating foam tongue
  float dampGlint = smoothstep(wetZoneEdge - 18.0, wetZoneEdge - 3.0, sShore) * wetSandMask * (1.0 - uNight * 0.55);
  beachCol += mix(vec3(0.10, 0.09, 0.07), vec3(0.14, 0.10, 0.08), uSunset) * dampGlint * (0.45 + 0.55 * wetDecay);

  // ---- 3. 3-Zone Tropical Watercolor Ocean + Submerged Sea Turtles ----
  float waterDepth = swashReach - sShore;
  float waterMask = smoothstep(-2.4, 3.2, waterDepth);

  // Sample real hand-painted cobalt/cerulean wet-on-wet watercolor ocean texture
  vec3 paintedSea = sampleSeaArt(pCss, fDisp, uWaveTime);
  float seaBrushLum = dot(paintedSea, vec3(0.24, 0.48, 0.28));

  // Beer-Lambert depth color absorption: crystal glass shallows -> turquoise -> electric cerulean -> deep cobalt!
  float tShallow = smoothstep(0.0, 52.0, waterDepth);
  float tMid     = smoothstep(42.0, 148.0, waterDepth);
  float tDeep    = smoothstep(135.0, 290.0, waterDepth);

  vec3 waterTone = mix(seaGlass, seaShallow, tShallow);
  waterTone = mix(waterTone, seaMid, tMid);
  waterTone = mix(waterTone, seaDeep, tDeep);

  // Blend authentic watercolor brush pigment variation from uSeaTex strongly into mid & deep ocean
  vec3 gradedPaintedSea = mix(
    mix(paintedSea, paintedSea * vec3(1.12, 0.78, 0.86) + vec3(0.08, 0.03, 0.06), uSunset * 0.80),
    paintedSea * vec3(0.22, 0.34, 0.52) + vec3(0.008, 0.022, 0.068),
    uNight * 0.88
  );
  vec3 seaCol = mix(waterTone * (0.86 + 0.28 * seaBrushLum), mix(waterTone, gradedPaintedSea, 0.62), smoothstep(32.0, 155.0, waterDepth));

  // Translucent glass-water visibility right at the shallow sandy edge (golden sand glows through aqua water!)
  float sandSeeThrough = exp(-max(0.0, waterDepth) / 28.0);
  seaCol = mix(seaCol, mix(dampSand, seaGlass, 0.34), sandSeeThrough * 0.78);

  // Sunlit underwater caustics shimmering across shallow & mid-shallow turquoise seabed
  float causticZone = smoothstep(4.0, 22.0, waterDepth) * (1.0 - smoothstep(68.0, 145.0, waterDepth));
  if (causticZone > 0.005) {
    float caust = evalCaustics(pCss, fDisp, uWaveTime);
    vec3 caustCol = mix(mix(vec3(0.85, 0.99, 0.96), vec3(1.0, 0.86, 0.72), uSunset), vec3(0.40, 0.75, 0.92), uNight);
    seaCol += caustCol * caust * causticZone * mix(0.22, 0.08, uNight);
  }

  // Composite SUBMERGED Sea Turtles (+ soft seabed shadow) UNDER the turquoise water & UNDER breaking white foam!
  vec4 underSample = texture(uUnderTex, screenUv);
  if (underSample.a > 0.004 && waterDepth > 6.0) {
    vec3 uCol = clamp(underSample.rgb / underSample.a, 0.0, 1.0);
    // Tint turtle naturally by water depth so it truly sits submerged beneath clear tropical water!
    float submergeDepth = clamp((waterDepth - 14.0) / 170.0, 0.16, 0.72);
    vec3 tintedTurtle = mix(uCol, mix(seaShallow, seaMid, submergeDepth), 0.30 + submergeDepth * 0.38);
    // Mood-grade turtle gently
    tintedTurtle = mix(tintedTurtle, tintedTurtle * vec3(1.02, 0.84, 0.78), uSunset * 0.65);
    tintedTurtle = mix(tintedTurtle, tintedTurtle * vec3(0.32, 0.50, 0.66), uNight * 0.82);
    float visMask = smoothstep(8.0, 26.0, waterDepth) * (1.0 - smoothstep(185.0, 310.0, waterDepth) * 0.45);
    seaCol = mix(seaCol, tintedTurtle, underSample.a * visMask * 0.88);
  }

  // Reflected 3D Astronomical Moon Disc & silver glitter path on open deep ocean (Night)
  applySeaMoonReflection(seaCol, pCss, fDisp, swell, max(0.0, waterDepth), uWaveTime, uNight, uMoonPhase);

  // Subtle matte white gouache sun-flecks sparkling on deep cobalt swells (exact detail from painting!)
  float seaSpark = evalOceanSparkles(pCss, uWaveTime, fDisp, max(0.0, waterDepth));
  if (seaSpark > 0.004) {
    vec3 sparkCol = mix(mix(vec3(0.99, 0.99, 0.97), vec3(1.0, 0.88, 0.78), uSunset), vec3(0.80, 0.94, 1.0), uNight);
    seaCol = mix(seaCol, sparkCol, seaSpark * mix(0.76, 0.52, uNight));
  }

  // ---- 4. Authentic Hand-Painted LACY WHITE GOUACHE BREAKING WAVES ----
  float totalFoam = 0.0;
  float biolumEnergy = 0.0;

  if (uWaveAmp > 0.01 && waterDepth > -4.0) {
    float laceWeb = evalFoamLace(pCss, fDisp, uWaveTime, 0.65);
    float fineLace = evalFoamLace(pCss * 1.45 + vec2(93.0, -47.0), fDisp * 0.8, uWaveTime * 1.15, 0.35);

    // A) Primary Swash Lip right along the beach edge (thin crisp bright scalloped gouache ribbon + trailing bubbly web!)
    float swashEdge = exp(-pow((waterDepth - 2.2) / 4.2, 2.0)) * (0.72 + 0.28 * nMid.g);
    float swashTrail = smoothstep(0.0, 10.0, waterDepth) * (1.0 - smoothstep(10.0, 44.0, waterDepth))
                     * laceWeb * (0.52 + 0.48 * swashEnv);
    float foamSwash = clamp(swashEdge * (0.78 + 0.22 * fineLace) + swashTrail * 0.82, 0.0, 1.0);

    // B) Mid-Surf Breaking Wave Train (2 staggered rolling lace breakers marching shoreward through cerulean zone!)
    float waveWarp = (nMacro.r - 0.5) * 44.0 + (nMid.b - 0.5) * 20.0 + swell * 8.0;
    float waveSpace = (waterDepth + waveWarp) / 96.0 + uWaveTime * 0.215;

    // Primary breaker band (depth 38..145px) — thick painterly white breaking crest + trailing open lace mesh!
    float wFrac1 = fract(waveSpace);
    float crest1 = exp(-pow((wFrac1 - 0.22) / 0.085, 2.0));
    float laceTail1 = smoothstep(0.20, 0.30, wFrac1) * (1.0 - smoothstep(0.30, 0.72, wFrac1)) * laceWeb;
    float midZoneMask = smoothstep(24.0, 56.0, waterDepth) * (1.0 - smoothstep(138.0, 210.0, waterDepth));
    // Crisp dark-cerulean wave-trough shadow immediately in front of the breaking crest for authentic 3D wave height!
    float troughShadow1 = exp(-pow((wFrac1 - 0.13) / 0.065, 2.0)) * midZoneMask * uWaveAmp;
    seaCol *= 1.0 - troughShadow1 * 0.18;

    float foamMid = (crest1 * (0.68 + 0.32 * fineLace) + laceTail1 * 0.88) * midZoneMask;

    // C) Outer Cobalt Swell Breaker (depth 125..245px) — looser lacy gouache whitecaps on deep cobalt water!
    float wFrac2 = fract(waveSpace * 0.82 + 0.48);
    float crest2 = exp(-pow((wFrac2 - 0.25) / 0.075, 2.0)) * (0.45 + 0.55 * laceWeb);
    float laceTail2 = smoothstep(0.24, 0.36, wFrac2) * (1.0 - smoothstep(0.36, 0.68, wFrac2)) * fineLace * 0.65;
    float outerZoneMask = smoothstep(115.0, 165.0, waterDepth) * (1.0 - smoothstep(215.0, 305.0, waterDepth));
    float foamOuter = (crest2 * 0.75 + laceTail2 * 0.55) * outerZoneMask * (0.60 + 0.40 * nMacro.g);

    totalFoam = clamp((foamSwash * 0.94 + foamMid * 0.92 + foamOuter * 0.72) * uWaveAmp, 0.0, 1.0);
    // Paper-tooth matte gouache modulation (feels painted on textured paper, zero smooth plastic!)
    totalFoam *= 0.88 + 0.12 * nPaper.r;

    // Bioluminescent plankton agitation peaks strictly on active breaking wave crests & swash foam!
    biolumEnergy = clamp((swashEdge * 0.95 + crest1 * midZoneMask * 1.10 + laceTail1 * midZoneMask * 0.65 + crest2 * outerZoneMask * 0.55) * uWaveAmp, 0.0, 1.0);
  }

  // Combine beach & ocean cleanly
  vec3 col = mix(beachCol, seaCol, waterMask);

  // Paint matte white gouache foam waves over ocean & swash edge
  if (totalFoam > 0.004) {
    vec3 litFoam = foamCol * (1.0 + paperTooth * 0.035);
    col = mix(col, litFoam, smoothstep(0.05, 0.88, totalFoam) * mix(0.95, 0.82, uNight));
  }

  // Nighttime Bioluminescent Plankton Glow along breaking waves & foam edges!
  if (uNight > 0.01 && uBiolum > 0.01 && biolumEnergy > 0.01) {
    float bioShimmer = 0.72 + 0.28 * texN(pCss + vec2(uWaveTime * 14.0, -uWaveTime * 10.0), 0.0085).r;
    vec3 bioCore = vec3(0.18, 0.92, 1.00);
    vec3 bioHalo = vec3(0.06, 0.55, 0.96);
    vec3 bioCol  = mix(bioHalo, bioCore, smoothstep(0.25, 0.85, biolumEnergy));
    col += bioCol * pow(biolumEnergy, 1.25) * bioShimmer * uNight * uBiolum * 0.72;
  }

  // ---- 5. Hand-Painted Surface Actors (Floating Surfboards, Foam Wakes & Dry-Sand Starfish) ----
  vec4 surfSample = texture(uSurfaceTex, screenUv);
  if (surfSample.a > 0.004) {
    vec3 aCol = clamp(surfSample.rgb / surfSample.a, 0.0, 1.0);
    // Harmonious Day -> Golden Sunset -> Moonlit Night grading on boards & beach props
    vec3 sunsetAct = aCol * vec3(1.03, 0.85, 0.78) + vec3(0.05, 0.015, 0.01) * (1.0 - aCol.b);
    vec3 nightAct  = aCol * vec3(0.38, 0.52, 0.70);
    // Subtle bioluminescent edge tint on white surfboard wakes at night
    float isWake = smoothstep(0.84, 0.96, min(aCol.r, min(aCol.g, aCol.b))) * smoothstep(2.0, 20.0, waterDepth);
    nightAct += vec3(0.16, 0.86, 1.00) * isWake * uBiolum * 0.55;
    aCol = mix(mix(aCol, sunsetAct, uSunset * 0.84), nightAct, uNight * 0.88);
    aCol *= 1.0 + paperTooth * 0.025;
    col = mix(col, aCol, surfSample.a);
  }

  // Unified matte cold-press paper texture finish
  col *= 1.0 + paperTooth * 0.024;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
