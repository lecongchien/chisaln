/**
 * Summer Surf Cove WebGL2 Shader — Physically-Grounded Watercolor & Gouache Ocean Edition
 * Authentic aerial tropical surf optics blended seamlessly with matte hand-painted Arches watercolor:
 *   1. True Beer-Lambert exponential light absorption over refracted sunlit golden seabed sand:
 *      crystal-clear glass shallows -> luminous turquoise -> electric cerulean -> deep cobalt-Prussian.
 *   2. Coherent directional 3D ocean swells rolling shoreward from open sea with sunlit windward crests,
 *      deep cobalt troughs, subtle wave refraction/shoaling near shore, and refracted seabed caustics
 *      (including sunlit caustic ripples dancing directly across submerged sea turtles!).
 *   3. Genuine 2D Voronoi (F2 - F1) cellular seafoam webbing (natural bubbly lace filaments enclosing
 *      clear cerulean-turquoise water pools — zero fuzzy digital squiggle noise or conveyor-belt rings!).
 *   4. Physically-timed asymmetric swash & slow-drying wet beach sand with a crisp 3px water-lip
 *      refraction shadow on damp sand + gentle wind-sculpted dry sand ripples.
 *   5. Tropical Summer Day · Golden Coral Sunset · Moonlit Bioluminescent Night (wave-agitated cyan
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
const vec2 SWELL_DIR = vec2(0.36, 0.933);   // Coherent ocean swell marching from upper-left toward beach
const vec2 SWELL_PRP = vec2(-0.933, 0.36);
const float PI       = 3.14159265;
const float TAU      = 6.28318530;

// Tropical Summer Day Reference Palette (grounded in physical coastal watercolor optics)
const vec3 D_SEA_DEEP    = vec3(0.042, 0.215, 0.465);
const vec3 D_SEA_CERUL   = vec3(0.048, 0.435, 0.785);
const vec3 D_SEA_TURQ    = vec3(0.245, 0.795, 0.835);
const vec3 D_SAND_DRY    = vec3(0.962, 0.922, 0.802);
const vec3 D_SAND_WET    = vec3(0.725, 0.648, 0.495);
const vec3 D_FOAM        = vec3(0.992, 0.994, 0.986);

// Golden Coral Sunset Palette
const vec3 S_SEA_DEEP    = vec3(0.072, 0.132, 0.325);
const vec3 S_SEA_CERUL   = vec3(0.215, 0.325, 0.565);
const vec3 S_SEA_TURQ    = vec3(0.585, 0.545, 0.615);
const vec3 S_SAND_DRY    = vec3(0.945, 0.792, 0.678);
const vec3 S_SAND_WET    = vec3(0.625, 0.478, 0.435);
const vec3 S_FOAM        = vec3(0.995, 0.892, 0.815);

// Moonlit Bioluminescent Night Palette
const vec3 N_SEA_DEEP    = vec3(0.014, 0.046, 0.128);
const vec3 N_SEA_CERUL   = vec3(0.028, 0.118, 0.258);
const vec3 N_SEA_TURQ    = vec3(0.072, 0.255, 0.378);
const vec3 N_SAND_DRY    = vec3(0.355, 0.405, 0.485);
const vec3 N_SAND_WET    = vec3(0.185, 0.245, 0.335);
const vec3 N_FOAM        = vec3(0.735, 0.855, 0.945);

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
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

// Natural diagonal tropical coastline SDF (matches surf-scene.js 1:1!)
float evalNaturalBaySdf(vec2 pCss, vec2 viewCss) {
  vec2 uv = pCss / max(vec2(1.0), viewCss);
  float coveCurve = sin(uv.x * 3.4 + 0.65) * 0.068 + cos(uv.x * 6.2 - 0.9) * 0.024;
  float shoreY = 0.72 - uv.x * 0.14 + coveCurve;
  return (uv.y - shoreY) * viewCss.y;
}

// Organic shoreline contour undulation
float evalShoreWarp(vec2 pCss) {
  vec4 n1 = texN(pCss + vec2(uSeed * 11.0, -uSeed * 5.0), 0.00115);
  vec4 n2 = texN(pCss + vec2(-uSeed * 7.0, uSeed * 13.0), 0.0034);
  float amp = 1.0 + uEdge * 0.022;
  return ((n1.r - 0.5) * 32.0 + (n2.g - 0.5) * 14.0) * amp;
}

// Seamless non-repeating warm golden watercolor sand texture
vec3 sampleSandArt(vec2 pCss) {
  vec2 uv1 = pCss / 640.0;
  vec2 rP  = vec2(pCss.x * 0.866 - pCss.y * 0.500, pCss.x * 0.500 + pCss.y * 0.866);
  vec2 uv2 = (rP + vec2(211.0, -137.0)) / 960.0;
  vec3 s1  = texture(uSandTex, uv1).rgb;
  vec3 s2  = texture(uSandTex, uv2).rgb;
  float w  = smoothstep(0.25, 0.75, texN(pCss + vec2(uSeed * 7.0), 0.0012).r);
  return mix(s1, s2, w * 0.55 + 0.22);
}

// Seamless animated wet-on-wet watercolor ocean pigment wash (zero tile repetition)
vec3 sampleSeaArt(vec2 pCss, vec2 fDisp, float t) {
  vec2 p1 = pCss + fDisp * 18.0 + SWELL_DIR * (t * 8.5);
  vec3 w1 = texture(uSeaTex, p1 / 560.0).rgb;
  vec2 rP = vec2(pCss.x * 0.540 - pCss.y * 0.841, pCss.x * 0.841 + pCss.y * 0.540);
  vec2 p2 = rP - fDisp * 22.0 + vec2(-t * 5.2, t * 6.8);
  vec3 w2 = texture(uSeaTex, (p2 + vec2(173.0, -219.0)) / 780.0).rgb;
  float w = smoothstep(0.24, 0.76, texN(pCss + fDisp * 24.0 + vec2(t * 2.0), 0.0018).r);
  return mix(w1, w2, w * 0.56 + 0.20);
}

// Smooth organic fluid shear advection (returns vec3(dispX, dispY, gentleSwell))
vec3 evalOceanFluid(vec2 pCss, float t) {
  vec2 f1 = texN(pCss + SWELL_DIR * (t * 14.0), 0.0024).rg - 0.5;
  vec2 f2 = texN(pCss * 1.45 - SWELL_PRP * (t * 9.5) + f1 * 44.0, 0.0052).rg - 0.5;
  vec2 f3 = texN(pCss * 2.15 + SWELL_DIR * (t * 12.0), 0.0094).rg - 0.5;
  vec2 disp = f1 * 1.15 + f2 * 0.72 + f3 * 0.34;
  float swell = clamp((f1.y + f2.x) * 1.35 + f3.y * 0.52, -1.0, 1.0);
  return vec3(disp, swell);
}

// Physically-inspired rolling 3D ocean surface elevation (coherent directional swells + organic chop!)
float evalOceanHeight(vec2 pCss, float t) {
  float along = dot(pCss, SWELL_DIR);
  float cross = dot(pCss, SWELL_PRP);
  // Gentle non-linear wave warp so wave fronts meander naturally across the cove (never ruler-straight!)
  float warpA = (texN(pCss * 0.0014 + vec2(t * 0.015, -t * 0.012), 1.0).r - 0.5) * 68.0;
  float warpB = (texN(pCss * 0.0036 - vec2(t * 0.025, t * 0.018), 1.0).g - 0.5) * 28.0;

  // Gerstner-like peaked ocean swells (sharper crests, broader flat troughs via pow/abs shaping!)
  float p1 = (along + warpA) * 0.036 - t * 1.35 + sin(cross * 0.009 + t * 0.35) * 0.85;
  float w1 = pow(0.5 + 0.5 * sin(p1), 1.75);

  float p2 = (along * 0.88 - cross * 0.32 + warpB) * 0.062 - t * 1.85;
  float w2 = pow(0.5 + 0.5 * sin(p2), 1.55);

  // Fine wind-driven surface ripples
  float w3 = texN(vec2(along * 0.018 - t * 0.14, cross * 0.012 + t * 0.06), 1.0).b;
  float w4 = texN(vec2(along * 0.034 + t * 0.09, cross * 0.026 - t * 0.11), 1.0).r;

  return w1 * 0.48 + w2 * 0.28 + w3 * 0.15 + w4 * 0.09;
}

// True 2D Voronoi cellular edge distance (returns vec2(F1, F2 - F1))
// F2 - F1 -> 0 along natural 120-deg bubble web filaments; large inside open blue water holes!
vec2 voronoiCell(vec2 p, float jitter) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g) * jitter + (1.0 - jitter) * 0.5;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) {
        md2 = md1;
        md1 = d;
      } else if (d < md2) {
        md2 = d;
      }
    }
  }
  return vec2(sqrt(md1), sqrt(md2) - sqrt(md1));
}

// Authentic delicate lacy white gouache seafoam webbing (Voronoi bubble cells warped by ocean shear!)
// Zero muddy squiggles — produces crisp open marbled seafoam lace with clear blue water pools inside!
float evalVoronoiFoamLace(vec2 pCss, vec2 fDisp, float t, float density) {
  vec2 flow = pCss + fDisp * 18.0 + SWELL_DIR * (t * 10.5);
  // Subtle organic liquid distortion so bubble webs bend organically with the breaking surf
  vec2 curl = (texN(flow, 0.012).rg - 0.5) * 16.0;
  vec2 q = flow + curl;

  // Coarse open lacy bubble rings (~42px cells) — big clear water windows inside!
  vec2 vBig = voronoiCell(q / 42.0, 0.88);
  // Medium secondary bubbly mesh (~19px cells)
  vec2 vMed = voronoiCell((q + vec2(57.3, -31.9)) / 19.0, 0.86);

  // Adaptive filament thickness controlled smoothly by local wave foam density (0..1)
  float thickBig = mix(0.045, 0.24, density);
  float thickMed = mix(0.030, 0.19, density);

  float webBig = 1.0 - smoothstep(thickBig * 0.35, thickBig + 0.045, vBig.y);
  float webMed = (1.0 - smoothstep(thickMed * 0.30, thickMed + 0.040, vMed.y)) * (0.45 + 0.55 * density);

  // Natural tiny foam bubble specks nestled around the filament intersections
  float nodes = (1.0 - smoothstep(0.05, 0.18, vMed.y)) * smoothstep(0.55, 0.90, texN(q, 0.038).b);
  // Break up uniform coverage organically so some patches open into pure glass water
  float patchVar = smoothstep(0.18, 0.82, texN(flow * 0.85, 0.0075).r + density * 0.42);
  return clamp((max(webBig, webMed * 0.88) + nodes * 0.35) * patchVar, 0.0, 1.0);
}

// Real Voronoi-like refracted sunlight caustics shimmering across sunlit shallow seabed sand
float evalSunCaustics(vec2 pCss, vec2 fDisp, float t) {
  vec2 q1 = (pCss + fDisp * 12.0 + SWELL_DIR * (t * 12.0)) / 38.0;
  vec2 q2 = (pCss - fDisp * 10.0 + SWELL_PRP * (t * 8.5) + vec2(43.1, -29.4)) / 27.0;
  vec2 c1 = voronoiCell(q1, 0.82);
  vec2 c2 = voronoiCell(q2, 0.82);
  float net1 = 1.0 - smoothstep(0.02, 0.22, c1.y);
  float net2 = 1.0 - smoothstep(0.02, 0.20, c2.y);
  return clamp(net1 * 0.65 + net2 * 0.50, 0.0, 1.0);
}

// Crisp matte white gouache sun-flecks & tiny wind-driven sea-spray dots on deep cobalt water
float evalOceanSparkles(vec2 pCss, float t, vec2 fDisp, float depth, float waveLit) {
  float openMask = smoothstep(55.0, 175.0, depth);
  if (openMask < 0.01) return 0.0;
  vec2 p = pCss + fDisp * 9.0 + SWELL_DIR * (t * 5.0);
  vec2 cell = floor(p / 28.0);
  float r = hash21(cell + uSeed * 4.3);
  if (r < 0.86) return 0.0;
  vec2 off = hash22(cell + vec2(13.7, 41.2));
  vec2 gv = fract(p / 28.0) - (0.18 + off * 0.64);
  float d = length(gv * vec2(0.9, 1.35));
  float pulse = pow(0.5 + 0.5 * sin(t * (1.5 + r * 1.9) + r * 52.0), 4.0);
  // Sparkles pop naturally on sunlit wave crests!
  float crestBias = 0.45 + 0.55 * clamp(waveLit * 0.5 + 0.5, 0.0, 1.0);
  return (1.0 - smoothstep(0.016, 0.072, d)) * (0.30 + 0.70 * pulse) * openMask * crestBias;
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

  // Specular silver glitter corridor strictly along -LIGHT = (+0.60, +0.80)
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

  // Mood-graded physical watercolor tones
  vec3 seaDeep  = mix(mix(D_SEA_DEEP,  S_SEA_DEEP,  uSunset), N_SEA_DEEP,  uNight);
  vec3 seaCerul = mix(mix(D_SEA_CERUL, S_SEA_CERUL, uSunset), N_SEA_CERUL, uNight);
  vec3 seaTurq  = mix(mix(D_SEA_TURQ,  S_SEA_TURQ,  uSunset), N_SEA_TURQ,  uNight);
  vec3 sandDry  = mix(mix(D_SAND_DRY,  S_SAND_DRY,  uSunset), N_SAND_DRY,  uNight);
  vec3 sandWet  = mix(mix(D_SAND_WET,  S_SAND_WET,  uSunset), N_SAND_WET,  uNight);
  vec3 foamCol  = mix(mix(D_FOAM,      S_FOAM,      uSunset), N_FOAM,      uNight);

  vec4 nMacro = texN(pCss + vec2(uSeed * 17.0), 0.0012);
  vec4 nMid   = texN(pCss + vec2(-uSeed * 9.0, uSeed * 13.0), 0.0044);
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nFine  = texN(pCss + vec2(41.3, 17.9), 0.068);
  float paperTooth = (nPaper.b - 0.5) * 0.65 + (nFine.b - 0.5) * 0.35;

  // Unified coastline SDF: smooth organic cove union of natural bay + desktop icon lagoons
  float baySdf = evalNaturalBaySdf(pCss, viewCss);
  float rawSdf = baySdf;
  if (uAdaptive >= 0.5) {
    float iconSdf = sampleField(pCss);
    rawSdf = smin(iconSdf, baySdf, 42.0);
  }
  float shoreWarp = evalShoreWarp(pCss);
  float sShore = rawSdf + shoreWarp;

  // Organic fluid currents + true 3D directional ocean swell heightfield & slope along LIGHT!
  vec3 fluid = evalOceanFluid(pCss, uWaveTime);
  vec2 fDisp = fluid.xy;
  float swell = fluid.z;

  float hWave0 = evalOceanHeight(pCss, uWaveTime);
  float hWaveL = evalOceanHeight(pCss + LIGHT * 7.5, uWaveTime);
  float hWaveX = evalOceanHeight(pCss + vec2(6.0, 0.0), uWaveTime);
  float hWaveY = evalOceanHeight(pCss + vec2(0.0, 6.0), uWaveTime);
  float waveLit = clamp((hWave0 - hWaveL) * 4.8, -1.0, 1.0);
  vec2 waveGrad = vec2(hWaveX - hWave0, hWaveY - hWave0);

  // ---- 1. Asymmetric Shoreline Swash & Slow-Drying Wet Beach Sand Physics ----
  // Two slightly offset coastal wave rhythms make shoreline surges feel genuinely organic & non-robotic!
  float alongMod = nMacro.g * 3.1 + nMid.r * 1.1 + dot(pCss, SWELL_PRP) * 0.0038;
  float cycA = fract((uWaveTime * 0.62 + alongMod) / TAU);
  float cycB = fract((uWaveTime * 0.41 + alongMod * 0.68 + 1.9) / TAU);

  // Fast energetic surge up the beach (0..0.30), smooth gravity backwash (0.30..0.95)
  float surgeA = smoothstep(0.0, 0.28, cycA) * (1.0 - smoothstep(0.28, 0.94, cycA));
  float surgeB = smoothstep(0.0, 0.30, cycB) * (1.0 - smoothstep(0.30, 0.92, cycB));
  float swashEnv = max(surgeA, surgeB * 0.78);
  float swashScallop = (nMid.g - 0.5) * 14.0 + (nMacro.b - 0.5) * 18.0;
  float swashReach = mix(-14.0, 32.0, swashEnv) + swashScallop * 0.55 + swell * 4.0;

  // Slow-drying wet sand memory behind max high-water reach!
  float wetMemA = 1.0 - smoothstep(0.25, 0.99, cycA);
  float wetMemB = 1.0 - smoothstep(0.27, 0.99, cycB);
  float wetMem  = max(wetMemA, wetMemB * 0.85);
  float wetHighMark = mix(14.0, 42.0, pow(max(0.0001, wetMem), 0.42)) + swashScallop * 0.45;
  float wetSandMask = 1.0 - smoothstep(wetHighMark - 14.0, wetHighMark + 9.0, sShore);

  // ---- 2. Hand-Painted Golden Beach Sand (Wind Ripples + Wet Swash Darkening + Water-Lip Shadow!) ----
  // Slight wave-refraction UV offset when viewed through shallow water!
  float waterDepth = swashReach - sShore;
  float refractAmt = smoothstep(0.0, 26.0, waterDepth) * (1.0 - smoothstep(85.0, 175.0, waterDepth));
  vec2 sandSamplePos = pCss + waveGrad * 68.0 * refractAmt;

  vec3 rawSand = sampleSandArt(sandSamplePos);
  vec3 sandArt = sandDry * clamp(rawSand / vec3(0.955, 0.915, 0.795), 0.74, 1.22);

  // Gentle wind-sculpted dry sand dune ripples lit softly along LIGHT=(-0.60,-0.80)
  float sAlong = dot(pCss, vec2(0.55, 0.835));
  float sCross = dot(pCss, vec2(-0.835, 0.55));
  float sandRip0 = texN(vec2(sAlong * 0.0075, sCross * 0.0022), 1.0).r;
  float sandRipL = texN(vec2((sAlong + dot(LIGHT, vec2(0.55, 0.835)) * 8.0) * 0.0075, sCross * 0.0022), 1.0).r;
  float sandRelief = clamp((sandRip0 - sandRipL) * 3.8, -1.0, 1.0) * smoothstep(26.0, 90.0, sShore);
  sandArt *= 1.0 + sandRelief * 0.048 + (nFine.r - 0.5) * 0.028;

  // Damp saturated golden-amber sand in recently-washed zone
  vec3 dampSand = mix(sandArt * 0.74, sandWet, 0.58);
  vec3 beachCol = mix(sandArt, dampSand, wetSandMask * 0.90);

  // Soft wet-sand sky reflection glaze right behind the retreating water tongue
  float wetSheen = smoothstep(wetHighMark - 22.0, wetHighMark - 4.0, sShore) * wetSandMask * (0.45 + 0.55 * wetMem);
  vec3 skyGlaze = mix(mix(vec3(0.76, 0.91, 0.96), vec3(0.98, 0.78, 0.68), uSunset), vec3(0.28, 0.42, 0.62), uNight);
  beachCol = mix(beachCol, mix(beachCol, skyGlaze, 0.24), wetSheen * 0.65);

  // #1 Realism Secret: crisp 3-5px dark refraction contact shadow cast by the advancing water lip onto wet sand!
  float lipShadow = exp(-pow((waterDepth + 2.8) / 3.4, 2.0)) * smoothstep(-9.0, -0.2, waterDepth);
  beachCol *= 1.0 - lipShadow * mix(0.22, 0.14, uNight);

  // ---- 3. Physical Beer-Lambert Tropical Watercolor Ocean + Refracted Seabed + Submerged Turtles ----
  float waterMask = smoothstep(-1.4, 2.2, waterDepth);
  float posDepth = max(0.0, waterDepth);

  // True exponential Beer-Lambert spectral absorption through clear tropical seawater!
  // Red absorbs fastest (~28px -> golden sand turns luminous aqua), Green next (~105px -> vivid cerulean),
  // Blue penetrates deepest (~240px -> velvety deep cobalt-Prussian!)
  vec3 transmittance = exp(-posDepth * vec3(0.030, 0.0098, 0.0042));
  // Scattered volume watercolor body color deepens smoothly from turquoise -> electric cerulean -> deep cobalt
  vec3 bodyScatter = mix(seaTurq, seaCerul, smoothstep(22.0, 118.0, posDepth));
  bodyScatter = mix(bodyScatter, seaDeep, smoothstep(105.0, 275.0, posDepth));

  // Real hand-painted cobalt-cerulean wet-on-wet watercolor pigment depth from uSeaTex
  vec3 paintedSea = sampleSeaArt(pCss, fDisp, uWaveTime);
  vec3 gradedPaintedSea = mix(
    mix(paintedSea, paintedSea * vec3(1.12, 0.78, 0.86) + vec3(0.06, 0.02, 0.05), uSunset * 0.80),
    paintedSea * vec3(0.20, 0.34, 0.54) + vec3(0.006, 0.018, 0.058),
    uNight * 0.88
  );
  // Harmonize watercolor brushwork into deep & cerulean volumes (preserves authentic matte watercolor texture!)
  float paintWeight = smoothstep(26.0, 140.0, posDepth) * 0.52;
  vec3 waterVolume = mix(bodyScatter, mix(bodyScatter, gradedPaintedSea, 0.72), paintWeight);

  // Refracted golden seabed sand visible through translucent shallows + sunlit Voronoi caustics!
  vec3 seabedCol = dampSand;
  float causticZone = smoothstep(3.0, 22.0, posDepth) * (1.0 - smoothstep(75.0, 165.0, posDepth));
  float caust = 0.0;
  if (causticZone > 0.005) {
    caust = evalSunCaustics(pCss, fDisp, uWaveTime);
    vec3 caustTint = mix(mix(vec3(0.95, 1.00, 0.94), vec3(1.00, 0.84, 0.68), uSunset), vec3(0.38, 0.72, 0.90), uNight);
    seabedCol += caustTint * caust * causticZone * mix(0.32, 0.10, uNight);
  }

  // Composite SUBMERGED Sea Turtles (+ seabed shadow) onto the refracted seabed BEFORE Beer-Lambert absorption!
  // -> Turtles genuinely sit UNDER translucent turquoise water, with sunlit caustics rippling across their shell!
  vec4 underSample = texture(uUnderTex, screenUv + waveGrad * 0.0045);
  if (underSample.a > 0.004 && posDepth > 6.0) {
    vec3 uCol = clamp(underSample.rgb / underSample.a, 0.0, 1.0);
    // Sunlit underwater caustics dance gently across the turtle's submerged emerald shell!
    uCol += vec3(0.75, 0.98, 0.92) * caust * causticZone * mix(0.24, 0.06, uNight);
    uCol = mix(uCol, uCol * vec3(1.02, 0.84, 0.78), uSunset * 0.68);
    uCol = mix(uCol, uCol * vec3(0.30, 0.48, 0.65), uNight * 0.82);
    float turtleVis = smoothstep(8.0, 24.0, posDepth) * (1.0 - smoothstep(175.0, 295.0, posDepth) * 0.55);
    seabedCol = mix(seabedCol, uCol, underSample.a * turtleVis * 0.92);
  }

  // Physical Beer-Lambert combination: transmitted refracted seabed + scattered tropical water volume!
  vec3 seaCol = seabedCol * transmittance + waterVolume * (1.0 - transmittance);

  // True 3D directional ocean swell shading (sunlit turquoise/cerulean wave crests + rich deep troughs!)
  float swellVis = smoothstep(14.0, 75.0, posDepth);
  float crestLit = smoothstep(0.08, 0.88, waveLit) * swellVis;
  float troughSh = smoothstep(0.08, 0.90, -waveLit) * swellVis;
  vec3 crestTint = mix(mix(vec3(0.42, 0.86, 0.94), vec3(0.92, 0.68, 0.64), uSunset), vec3(0.24, 0.48, 0.68), uNight);
  seaCol = mix(seaCol, mix(seaCol, crestTint, 0.36), crestLit * mix(0.55, 0.38, uNight));
  seaCol *= 1.0 - troughSh * mix(0.24, 0.18, uNight);

  // Reflected 3D Astronomical Moon Disc & shimmering silver glitter path on open ocean (Night)
  applySeaMoonReflection(seaCol, pCss, fDisp, swell, posDepth, uWaveTime, uNight, uMoonPhase);

  // Subtle matte white gouache sun-flecks popping on sunlit deep cobalt wave crests
  float seaSpark = evalOceanSparkles(pCss, uWaveTime, fDisp, posDepth, waveLit);
  if (seaSpark > 0.004) {
    vec3 sparkCol = mix(mix(vec3(0.99, 0.99, 0.97), vec3(1.0, 0.88, 0.78), uSunset), vec3(0.82, 0.95, 1.0), uNight);
    seaCol = mix(seaCol, sparkCol, seaSpark * mix(0.78, 0.52, uNight));
  }

  // ---- 4. Realistic Breaking Waves & True Voronoi Bubbly Gouache Seafoam Lace ----
  // Coherent directional swell bends gently as it shoals into shallow water (NO robotic bullseye rings!)
  float totalFoam = 0.0;
  float biolumEnergy = 0.0;

  if (uWaveAmp > 0.01 && waterDepth > -3.5) {
    // Blend directional swell phase (open ocean) smoothly into shoaled shoreline wave phase (near beach)
    float dirDist = dot(pCss, -SWELL_DIR);
    float shoalBlend = smoothstep(235.0, 48.0, posDepth);
    float waveWarp = (nMacro.r - 0.5) * 58.0 + (nMid.b - 0.5) * 24.0 + swell * 10.0;
    // Non-linear shoaling compression: waves slow & tighten naturally as they approach shallow sand!
    float compressedDepth = pow(max(0.0, posDepth), 0.86) * 2.15;
    float waveCoord = mix(dirDist * 0.68 + posDepth * 0.42, compressedDepth, shoalBlend) + waveWarp;

    // Two distinct organic breaking wave zones (mid-surf primary breaker + outer cobalt whitecap)
    float ph1 = fract(waveCoord / 145.0 + uWaveTime * 0.165);
    float ph2 = fract((waveCoord * 0.78 + 78.0) / 165.0 + uWaveTime * 0.132);

    // 4A) Crisp scalloped swash foam lip right where clear water meets wet golden sand + receding lacy veil!
    float swashLip   = exp(-pow((posDepth - 2.6) / 3.2, 2.0)) * (0.68 + 0.32 * nMid.g);
    float swashVeil  = smoothstep(0.0, 9.0, posDepth) * (1.0 - smoothstep(10.0, 48.0, posDepth)) * (0.45 + 0.55 * swashEnv);

    // 4B) Primary Surf Breaker (breaks organically in cerulean-turquoise transition depth ~42..155px!)
    float midBand = smoothstep(24.0, 58.0, posDepth) * (1.0 - smoothstep(130.0, 215.0, posDepth));
    // Asymmetric curling wave crest (sharp white front lip + wide trailing aerated foam field!)
    float crestFront1 = exp(-pow((ph1 - 0.18) / 0.055, 2.0)) * midBand * (0.55 + 0.45 * nMacro.g);
    float foamTail1   = smoothstep(0.16, 0.24, ph1) * (1.0 - smoothstep(0.24, 0.68, ph1)) * midBand;
    // Subtle dark shaded underside directly ahead of the curling crest (gives genuine 3D breaker height!)
    float curlShadow  = exp(-pow((ph1 - 0.11) / 0.045, 2.0)) * midBand * uWaveAmp;
    seaCol *= 1.0 - curlShadow * 0.22;

    // 4C) Secondary Outer Cobalt Breaker (looser painterly whitecap web in deeper blue water ~125..245px!)
    float outerBand   = smoothstep(105.0, 162.0, posDepth) * (1.0 - smoothstep(215.0, 310.0, posDepth));
    float crestFront2 = exp(-pow((ph2 - 0.22) / 0.052, 2.0)) * outerBand * smoothstep(0.28, 0.76, nMacro.b);
    float foamTail2   = smoothstep(0.20, 0.28, ph2) * (1.0 - smoothstep(0.28, 0.62, ph2)) * outerBand * 0.75;

    float laceEnvelope = clamp(swashVeil * 0.85 + foamTail1 * 0.95 + foamTail2 * 0.72, 0.0, 1.0);
    float solidCrest   = clamp(swashLip * 0.92 + crestFront1 * 0.94 + crestFront2 * 0.70, 0.0, 1.0);

    // Only evaluate Voronoi bubble web where foam is actually present -> blazing 60 FPS!
    float vorLace = 0.0;
    if (laceEnvelope > 0.015 || solidCrest > 0.04) {
      vorLace = evalVoronoiFoamLace(pCss, fDisp, uWaveTime, clamp(laceEnvelope + solidCrest * 0.5, 0.0, 1.0));
    }

    // Crisp opaque gouache foam front + open lacy webbed foam trails revealing electric blue pools inside!
    float foamFinal = max(solidCrest * (0.64 + 0.36 * vorLace), laceEnvelope * vorLace * 0.96);
    totalFoam = clamp(foamFinal * uWaveAmp, 0.0, 1.0);
    // Matte cold-press paper texture tooth on gouache foam
    totalFoam *= 0.88 + 0.12 * nPaper.r;

    // Bioluminescence peaks sharply on active turbulent breaking crests & frothy bubble edges!
    biolumEnergy = clamp((swashLip * 0.95 + crestFront1 * 1.15 + foamTail1 * vorLace * 0.85 + crestFront2 * 0.75) * uWaveAmp, 0.0, 1.0);
  }

  // Seamless shore transition (wet golden beach <-> crystal glass ocean)
  vec3 col = mix(beachCol, seaCol, waterMask);

  // Composite crisp matte white gouache lace seafoam over water & swash zone
  if (totalFoam > 0.005) {
    vec3 litFoam = foamCol * (1.0 + paperTooth * 0.032);
    // Subtle soft cool-aqua underside tint on thin lacy foam edges for painterly integration
    vec3 foamEdgeCol = mix(seaTurq, litFoam, smoothstep(0.12, 0.68, totalFoam));
    col = mix(col, foamEdgeCol, smoothstep(0.06, 0.86, totalFoam) * mix(0.96, 0.84, uNight));
  }

  // Nighttime Bioluminescent Plankton Glow strictly along turbulent breaking crests & Voronoi bubble webs!
  if (uNight > 0.01 && uBiolum > 0.01 && biolumEnergy > 0.01) {
    float bioShimmer = 0.70 + 0.30 * texN(pCss + vec2(uWaveTime * 14.0, -uWaveTime * 10.0), 0.0085).r;
    vec3 bioCore = vec3(0.20, 0.94, 1.00);
    vec3 bioHalo = vec3(0.05, 0.56, 0.96);
    vec3 bioCol  = mix(bioHalo, bioCore, smoothstep(0.24, 0.84, biolumEnergy));
    col += bioCol * pow(biolumEnergy, 1.25) * bioShimmer * uNight * uBiolum * 0.74;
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
    aCol *= 1.0 + paperTooth * 0.024;
    col = mix(col, aCol, surfSample.a);
  }

  // Unified matte cold-press watercolor paper tooth finish
  col *= 1.0 + paperTooth * 0.022;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
