/**
 * Four-Season Ghibli Tree & Mirror Lake WebGL2 Shader — Kazuo Oga / Studio Ghibli Edition
 * Multi-plane physically-coherent hand-painted seasonal architecture:
 *   1. Live Seasonal x Time-of-Day Studio Ghibli Sky (Spring / Summer / Autumn / Winter x
 *      Day / Alpenglow Sunset / Starlit Night with twinkling stars, Milky Way & 3D Moon).
 *   2. Seamless hand-painted Studio Ghibli cumulus clouds (uCloudsTex) drifting calmly BEHIND
 *      the distant watercolor mountain hills, parting softly around desktop icons.
 *   3. Painterly Kazuo Oga watercolor distant mountain horizon (uMtnTex) dynamically relit by
 *      season (Spring jade mist -> Summer emerald -> Autumn amber-indigo -> Winter frosted peaks)
 *      and time of day, plus gossamer drifting mountain valley mist.
 *   4. TRUE 3D Ray-Plane Intersection & Physical Schlick Fresnel Mirror Lake below HORIZON_Y (0.685):
 *      - 6-octave anisotropic wind wavelets + calm glassy wind-slick mirror lanes
 *      - Reflects live sky, hand-painted clouds, distant hills, 3D Moon AND the swaying four-season
 *        tree canopy overhanging the lake in real time!
 *      - Physical GGX micro-facet sun/moon water sparkles (zero fake sine zebra stripes).
 *   5. Foreground Hero Ancient Ghibli Tree & Mossy Lakeside Promontory (uTreeTexA <-> uTreeTexB
 *      smoothly morphing across Spring Sakura / Summer Emerald / Autumn Maple / Winter Snow),
 *      anchored flush to the bottom-right foreground with subtle living breeze sway in its boughs.
 *   6. Seasonal canopy particles (sakura petals, sunlit leaves & night fireflies, crimson autumn
 *      maple leaves, winter snowfall + delicate lake touchdown ripples) composited via uActorsTex.
 */
export const ALPINELAKE_FS = `#version 300 es
precision highp float;

uniform sampler2D uFA;
uniform sampler2D uFB;
uniform sampler2D uNoise;
uniform sampler2D uMtnTex;
uniform sampler2D uCloudsTex;
uniform sampler2D uTreeTexA;
uniform sampler2D uTreeTexB;
uniform sampler2D uTreeRigTex;
uniform sampler2D uActorsTex;
uniform sampler2D uMoonTex;

uniform vec2 uRes;
uniform vec2 uGrid;
uniform float uStep;
uniform float uDpr;
uniform float uMix;
uniform float uTime;
uniform float uFlowTime;
uniform float uAdaptive;
uniform float uClouds;
uniform float uMist;
uniform float uRipple;
uniform float uSeed;
uniform float uSunset;
uniform float uNight;
uniform vec4 uSeasonW;       // x=Spring, y=Summer, z=Autumn, w=Winter (normalized sum = 1.0)
uniform float uTreeBlend;    // 0..1 smooth cross-dissolve from uTreeTexA -> uTreeTexB
uniform float uMoonPhase;
uniform vec3 uMoonPos;       // xy = sky moon center in normalized screen UV (0..1), z = radius in CSS px

out vec4 fragColor;

const float PI        = 3.14159265;
const float TAU       = 6.28318530;
const float HORIZON_Y = 0.685; // 68.5% sky & distant watercolor hills, 31.5% 3D Fresnel mirror lake!
const float INV_FOCAL = 0.36;  // Natural cinematic landscape perspective compression

const mat2 ROT_B = mat2(0.94, 0.34, -0.34, 0.94);

vec4 texN(vec2 p, float scale) {
  return texture(uNoise, p * scale);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float sampleField(vec2 pCss) {
  vec2 uv = (pCss / uStep + 0.5) / uGrid;
  float a = textureLod(uFA, uv, 0.0).r;
  float b = textureLod(uFB, uv, 0.0).r;
  return mix(a, b, uMix);
}

// Compute foreground square 1:1 tree placement box anchored cleanly to the bottom-right corner
// Returns vec4(leftX, topY, width, height) in normalized screen UV!
vec4 getTreeBounds(float aspect) {
  float h = 1.02;
  float w = min(0.82, h / max(0.85, aspect));
  // Anchor flush to right & bottom screen edges (matches thumbnail composition & leaves left open for icons!)
  return vec4(1.0 - w, 1.0 - h, w, h);
}

// Shared traveling aerodynamic wind-gust wave sweeping right-to-left across the ancient tree!
// Produces calm breathing intervals interrupted by real rolling breeze waves & turbulent eddies.
float evalTreeWindGust(vec2 tuv, float flowT) {
  // Primary gust front rolling right-to-left (x=1.0 -> x=0.0) so right boughs sway first, then left tips whip 0.6s later!
  float wavePos = tuv.x * 3.4 + tuv.y * 0.95 + flowT * 1.42;
  float primary = 0.5 + 0.5 * sin(wavePos);
  float swell   = 0.5 + 0.5 * sin(wavePos * 0.43 + 1.85);
  float gustEnv = pow(primary * 0.62 + swell * 0.38, 1.75);
  // Localized turbulent wind eddy from seamless noise
  float eddy = texture(uNoise, vec2(tuv.x * 0.55 + flowT * 0.16, tuv.y * 0.55 - flowT * 0.06)).r - 0.5;
  return 0.22 + gustEnv * 0.95 + eddy * 0.38;
}

// Helper: premultiplied-alpha safe seasonal texture pair sample
vec4 sampleSeasonPair(vec2 uv) {
  if (uv.x < 0.001 || uv.x > 0.999 || uv.y < 0.001 || uv.y > 0.999) return vec4(0.0);
  vec4 tA = texture(uTreeTexA, uv);
  if (uTreeBlend <= 0.002) return tA;
  vec4 tB = texture(uTreeTexB, uv);
  float aOut = mix(tA.a, tB.a, uTreeBlend);
  if (aOut < 0.003) return vec4(0.0);
  vec3 preCol = mix(tA.rgb * tA.a, tB.rgb * tB.a, uTreeBlend);
  return vec4(clamp(preCol / aOut, 0.0, 1.0), aOut);
}

// Multi-Scale Real Wind-Physics Tree Sampler (Rigid Ground + Elastic Cantilever Branches +
// Independent Out-of-Phase Foliage Clusters & Fluttering Leaf Gaps 'ke la' + Komorebi Sunlight Shimmer!)
vec4 sampleSeasonalTree(vec2 uv, float aspect, float flowT, out float outKomorebi) {
  outKomorebi = 0.0;
  vec4 box = getTreeBounds(aspect);
  if (uv.x < box.x - 0.035 || uv.x > 1.008 || uv.y < box.y - 0.025 || uv.y > 1.005) {
    return vec4(0.0);
  }
  vec2 tuvBase = (uv - box.xy) / box.zw;
  if (tuvBase.x < -0.04 || tuvBase.x > 1.04 || tuvBase.y < -0.04 || tuvBase.y > 1.04) {
    return vec4(0.0);
  }

  // Sample exact pixel-locked physical Rig Map:
  // R = foliageMask (0=rigid rock/wood trunk, 1=leaf clusters), G = branchReach (0=root -> 1=far tips),
  // B = per-bough Voronoi cluster phase, A = leaf-gap ('ke la') outer edge flutter intensity!
  vec4 rig = texture(uTreeRigTex, clamp(tuvBase, 0.001, 0.999));
  float groundLock  = smoothstep(0.96, 0.84, tuvBase.y);
  float foliageMask = rig.r * groundLock;
  float reach       = rig.g * groundLock;
  float clPhase     = rig.b;
  float edgeFlutter = rig.a;

  // Bare wooden limbs in Winter flex elastically (~50% stiffer) with minimal leaf flutter
  float leafActive = 1.0 - uSeasonW.w * 0.88;
  float woodFlex   = mix(1.0, 0.56, uSeasonW.w);

  // 1. Macro Elastic Cantilever Beam Bend around Trunk Root Pivot (0.80, 0.82)
  // Rocky bank & roots have reach == 0.0 -> 100% immovable solid stone!
  float gust = evalTreeWindGust(tuvBase, flowT);
  float bendWeight = reach * reach * woodFlex;
  float bendAngle = (gust - 0.52) * 0.032 * bendWeight;
  vec2 pivot = vec2(0.80, 0.82);
  vec2 rel = tuvBase - pivot;
  // Smooth elastic arc rotation (negative angle bows overhanging left boughs gently leftward & slightly down!)
  float ca = cos(bendAngle);
  float sa = sin(bendAngle);
  vec2 tuvBent = pivot + vec2(rel.x * ca - rel.y * sa, rel.x * sa + rel.y * ca);

  // 2. Meso + Micro Individual Leaf-Cluster & 'Ke La' (Leaf-Gap) Flutter!
  // Neighboring clusters oscillate OUT OF PHASE (clPhase) so real sky gaps open & close between leaf bunches!
  float clFreq = 2.8 + clPhase * 2.6;
  float clSwayX = sin(flowT * clFreq + clPhase * TAU * 3.0 + tuvBase.y * 6.5) * (0.0045 + 0.0075 * gust);
  float clSwayY = cos(flowT * (clFreq * 1.18) + clPhase * TAU * 2.0 + tuvBase.x * 5.2) * (0.0032 + 0.0052 * gust);

  // Crisp high-frequency individual leaf-tip trembling right along outer edges & sky gaps ('ke la')!
  float microX = sin(flowT * 7.8 + tuvBase.x * 38.0 - tuvBase.y * 29.0 + clPhase * 9.0) * 0.0028 * gust;
  float microY = cos(flowT * 9.2 - tuvBase.x * 31.0 + tuvBase.y * 41.0 + clPhase * 7.0) * 0.0022 * gust;

  float leafDrive = foliageMask * leafActive;
  vec2 leafOffFront = vec2(
    clSwayX * (0.55 + 0.65 * edgeFlutter) + microX * edgeFlutter,
    clSwayY * (0.55 + 0.65 * edgeFlutter) + microY * edgeFlutter
  ) * leafDrive;

  // Front pass (crisp sunlit outer foliage + solid bent wood skeleton)
  vec2 tuvFront = tuvBent + leafOffFront;
  vec4 frontSample = sampleSeasonPair(tuvFront);

  // Re-check rig at displaced sample so rigid wood bark never smears into adjacent fluttering leaves
  vec4 rigFront = texture(uTreeRigTex, clamp(tuvFront, 0.001, 0.999));

  // 3. Depth-Separated Back Shadow Crown Pass (Phase-Lagged Parallax!)
  // Reveals shaded inner leaves shifting behind sunlit outer foliage as wind parts the 'ke la' gaps!
  vec4 finalTree = frontSample;
  if (leafActive > 0.05 && reach > 0.08 && frontSample.a < 0.96) {
    float gustLag = evalTreeWindGust(tuvBase + vec2(0.06, 0.02), flowT - 0.36);
    float bendLag = (gustLag - 0.52) * 0.020 * bendWeight;
    vec2 tuvBack = pivot + vec2(rel.x * cos(bendLag) - rel.y * sin(bendLag), rel.x * sin(bendLag) + rel.y * cos(bendLag));
    // Subtle opposite-phase inner bough drift so sky gaps breathe open and closed organically!
    tuvBack += vec2(
      -sin(flowT * 2.1 + clPhase * TAU + 1.4) * 0.0055,
       cos(flowT * 2.4 + clPhase * TAU + 0.8) * 0.0038
    ) * foliageMask * leafActive;

    vec4 backSample = sampleSeasonPair(tuvBack);
    float backIsLeaf = texture(uTreeRigTex, clamp(tuvBack, 0.001, 0.999)).r;
    // Only let deeper shaded back foliage peek through gaps behind front leaves (never duplicate thick trunk!)
    float backA = backSample.a * smoothstep(0.25, 0.72, backIsLeaf) * leafActive * 0.82;
    if (backA > 0.004) {
      vec3 backDark = backSample.rgb * vec3(0.76, 0.80, 0.88); // Authentic deeper canopy ambient occlusion!
      float outA = frontSample.a + backA * (1.0 - frontSample.a);
      if (outA > 0.003) {
        vec3 outRgb = (frontSample.rgb * frontSample.a + backDark * backA * (1.0 - frontSample.a)) / outA;
        finalTree = vec4(outRgb, outA);
      }
    }
  }

  // 4. Live 'Komorebi' Sun-Dapple Shimmer: sunlight flashes softly across flipping outer leaves during gusts!
  float flicker = sin(flowT * 5.6 + clPhase * 15.0 + tuvBase.x * 24.0 - tuvBase.y * 19.0);
  outKomorebi = flicker * clamp(gust * 0.85, 0.0, 1.3) * rigFront.r * (0.35 + 0.65 * rigFront.a) * leafActive;

  return finalTree;
}

// Mood-grade the hand-painted Ghibli tree for Day / Golden Alpenglow Sunset / Starlit Moonlit Night + Komorebi shimmer
vec3 gradeTreeColor(vec3 rawCol, vec2 uv, float aspect, float komorebi) {
  vec4 box = getTreeBounds(aspect);
  vec2 tuv = clamp((uv - box.xy) / box.zw, 0.0, 1.0);
  float lum = dot(rawCol, vec3(0.299, 0.587, 0.114));

  // Sun comes from upper-left: outer sunlit left foliage catches glowing golden-rose rim at Sunset!
  float sunlitSide = smoothstep(0.90, 0.15, tuv.x) * smoothstep(0.88, 0.18, tuv.y);
  float brightLeaf = smoothstep(0.32, 0.78, lum);

  // Day: authentic Kazuo Oga watercolor brushwork + subtle sunlit leaf-tilt shimmer ('komorebi') as gusts rustle foliage!
  vec3 colDay = rawCol * (1.0 + komorebi * (0.045 + 0.065 * sunlitSide));

  // Sunset: golden-coral grazing sunlight on left-facing boughs + velvety twilight indigo-violet shadows!
  vec3 sunShadow = rawCol * vec3(0.62, 0.50, 0.68) + vec3(0.015, 0.006, 0.025);
  vec3 sunLit    = rawCol * vec3(1.22, 0.86, 0.68) + vec3(0.11, 0.036, 0.014);
  vec3 colSun    = mix(sunShadow, sunLit, clamp(brightLeaf * 0.65 + sunlitSide * 0.45 + komorebi * 0.08, 0.0, 1.0));

  // Night: serene velvety moonlit indigo silhouette + subtle cool silver moonlight grazing upper canopy!
  vec3 ngtShadow = rawCol * vec3(0.14, 0.22, 0.38) + vec3(0.005, 0.012, 0.028);
  vec3 ngtMoon   = rawCol * vec3(0.32, 0.46, 0.68) + vec3(0.018, 0.034, 0.062);
  float moonSide = smoothstep(0.82, 0.10, tuv.y) * (0.45 + 0.55 * brightLeaf);
  vec3 colNgt    = mix(ngtShadow, ngtMoon, clamp(moonSide + komorebi * 0.05, 0.0, 1.0));

  return mix(mix(colDay, colSun, uSunset * 0.94), colNgt, uNight * 0.95);
}

// Crisp alpine twinkling starfield + delicate diagonal Milky Way dust band at Night
vec3 evalAlpineStars(vec2 uv, float t, float night) {
  if (night < 0.02) return vec3(0.0);
  float skyH = clamp(1.0 - uv.y / HORIZON_Y, 0.0, 1.0);
  if (skyH < 0.04) return vec3(0.0);

  vec3 stars = vec3(0.0);
  vec2 g1 = uv * vec2(88.0, 52.0);
  vec2 id1 = floor(g1);
  vec2 f1  = fract(g1) - 0.5;
  float h1 = hash21(id1 + 11.3);
  if (h1 > 0.966) {
    vec2 off = (vec2(hash21(id1 + 3.1), hash21(id1 + 7.7)) - 0.5) * 0.64;
    float d  = length(f1 - off);
    float tw = 0.70 + 0.30 * sin(t * (1.7 + fract(h1 * 37.0) * 2.2) + h1 * 90.0);
    float core = exp(-d * d * 100.0) * tw;
    vec3 tint = mix(vec3(0.84, 0.92, 1.00), vec3(1.00, 0.94, 0.84), fract(h1 * 19.0));
    stars += tint * core * 1.02;
  }

  vec2 g2 = uv * vec2(178.0, 104.0);
  vec2 id2 = floor(g2);
  vec2 f2  = fract(g2) - 0.5;
  float h2 = hash21(id2 + 41.7);
  if (h2 > 0.952) {
    vec2 off = (vec2(hash21(id2 + 5.9), hash21(id2 + 13.3)) - 0.5) * 0.66;
    float d  = length(f2 - off);
    float tw = 0.74 + 0.26 * sin(t * 2.0 + h2 * 70.0);
    stars += vec3(0.76, 0.88, 1.00) * exp(-d * d * 125.0) * tw * 0.54;
  }

  float mwBand = exp(-pow((uv.x * 0.62 + uv.y * 0.78 - 0.54) / 0.16, 2.0));
  float mwDust = texN(uv * vec2(2.6, 1.8) + vec2(0.14, 0.22), 1.0).r;
  vec3 milky = vec3(0.09, 0.15, 0.25) * mwBand * smoothstep(0.32, 0.80, mwDust) * smoothstep(0.08, 0.42, skyH);

  return (stars + milky) * smoothstep(0.05, 0.30, skyH) * night;
}

// 3D Astronomical Moon Disc rendered smoothly in the night sky (and mirrored cleanly in the lake!)
void applySkyMoon(inout vec3 skyCol, vec2 uv, vec2 viewCss, float night, float phase, bool isReflection) {
  if (night < 0.015 || uMoonPos.z < 4.0) return;

  vec2 pCss    = uv * viewCss;
  vec2 moonCss = uMoonPos.xy * viewCss;
  float mRad   = uMoonPos.z;
  vec2 mp      = pCss - moonCss;
  float dist   = length(mp);

  float moonTheta = phase * TAU;
  float illumFrac = 0.5 - 0.5 * cos(moonTheta);
  float phaseGlow = mix(0.22, 1.0, pow(max(0.0001, illumFrac), 0.62));

  float halo = exp(-dist / (mRad * 4.0)) * 0.20 + exp(-dist / (mRad * 1.50)) * 0.19;
  skyCol += vec3(0.55, 0.76, 0.96) * halo * phaseGlow * night;

  float disc = smoothstep(mRad + 1.5, mRad - 1.2, dist);
  if (disc > 0.002) {
    vec2 mLocal = mp / max(1.0, mRad);
    if (isReflection) mLocal.y = -mLocal.y;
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

    vec3 moonLit = mTex.rgb * regolith * relief * vec3(1.04, 1.01, 0.95);
    vec3 earthshine = skyCol * 0.88 + mTex.rgb * vec3(0.045, 0.074, 0.124) + vec3(0.008, 0.018, 0.032);
    vec3 moonCol = mix(earthshine, moonLit, litPhase);
    skyCol = mix(skyCol, moonCol, disc * night * (isReflection ? 0.86 : 0.98));
  }
}

// Unified Above-Horizon Scene Evaluator (Seasonal Ghibli Sky + Moon + Stars + Hand-Painted Clouds + Distant Hills + Mist)
// When isReflection == true, also composites the overhanging Four-Season Tree Canopy so the lake mirrors the live tree!
vec3 evalAboveHorizon(vec2 uv, vec2 viewCss, float t, float flowT, float iconClear, bool isReflection) {
  float skyFrac = clamp(uv.y / HORIZON_Y, 0.0, 1.0);
  float zenithExtra = clamp(-uv.y * 1.4, 0.0, 1.0);
  float aspect = viewCss.x / max(1.0, viewCss.y);

  // ---- 1. Seasonal Studio Ghibli Day Sky Palette (Spring / Summer / Autumn / Winter) ----
  // Spring: airy sakura cerulean -> soft pastel aqua-cream horizon
  vec3 sprTop = vec3(0.375, 0.675, 0.885);
  vec3 sprMid = vec3(0.615, 0.825, 0.940);
  vec3 sprHor = vec3(0.845, 0.925, 0.960);

  // Summer: vibrant Miyazaki vivid azure -> radiant pale sky-cyan horizon
  vec3 sumTop = vec3(0.245, 0.565, 0.865);
  vec3 sumMid = vec3(0.495, 0.755, 0.935);
  vec3 sumHor = vec3(0.795, 0.905, 0.965);

  // Autumn: crisp cobalt-cerulean -> warm soft honey-apricot horizon haze
  vec3 autTop = vec3(0.295, 0.545, 0.805);
  vec3 autMid = vec3(0.585, 0.745, 0.875);
  vec3 autHor = vec3(0.915, 0.875, 0.825);

  // Winter: serene pale Nordic-alpine slate-blue -> frosty pearl-white horizon
  vec3 winTop = vec3(0.455, 0.625, 0.795);
  vec3 winMid = vec3(0.685, 0.795, 0.895);
  vec3 winHor = vec3(0.875, 0.918, 0.955);

  vec3 dayTop = sprTop * uSeasonW.x + sumTop * uSeasonW.y + autTop * uSeasonW.z + winTop * uSeasonW.w;
  vec3 dayMid = sprMid * uSeasonW.x + sumMid * uSeasonW.y + autMid * uSeasonW.z + winMid * uSeasonW.w;
  vec3 dayHor = sprHor * uSeasonW.x + sumHor * uSeasonW.y + autHor * uSeasonW.z + winHor * uSeasonW.w;
  vec3 dayZen = dayTop * vec3(0.78, 0.86, 0.94);

  vec3 daySky = mix(mix(dayTop, dayMid, smoothstep(0.0, 0.56, skyFrac)), dayHor, smoothstep(0.48, 1.0, skyFrac));
  daySky = mix(daySky, dayZen, zenithExtra);

  // Golden-Rose Alpenglow Sunset Sky (warmer copper-gold in Autumn, rosy sakura-violet in Spring, crisp pink-ice in Winter)
  vec3 sunTop = mix(vec3(0.165, 0.245, 0.465), vec3(0.225, 0.225, 0.425), uSeasonW.x + uSeasonW.z);
  vec3 sunMid = mix(vec3(0.555, 0.375, 0.515), vec3(0.665, 0.415, 0.465), uSeasonW.z);
  vec3 sunHor = mix(vec3(0.985, 0.665, 0.445), vec3(0.985, 0.635, 0.525), uSeasonW.x + uSeasonW.w * 0.6);
  vec3 sunSky = mix(mix(sunTop, sunMid, smoothstep(0.0, 0.54, skyFrac)), sunHor, smoothstep(0.45, 1.0, skyFrac));
  sunSky = mix(sunSky, sunTop * 0.62, zenithExtra);

  vec2 aspectVec = vec2(aspect, 1.0);
  float sunDist  = length((uv - vec2(0.26, 0.44)) * aspectVec);
  sunSky += vec3(1.00, 0.76, 0.46) * exp(-sunDist * 2.4) * 0.34;

  // Starlit Alpine Midnight Sky
  vec3 ngtTop = vec3(0.024, 0.055, 0.142);
  vec3 ngtMid = vec3(0.052, 0.115, 0.242);
  vec3 ngtHor = vec3(0.095, 0.188, 0.335);
  vec3 ngtSky = mix(mix(ngtTop, ngtMid, smoothstep(0.0, 0.60, skyFrac)), ngtHor, smoothstep(0.54, 1.0, skyFrac));
  ngtSky = mix(ngtSky, ngtTop * 0.65, zenithExtra);

  vec3 col = mix(mix(daySky, sunSky, uSunset), ngtSky, uNight);

  // Subtle warm daytime Mie sunlight glow from upper-left (consistent with sunlit left tree canopy!)
  float daySun = exp(-length((uv - vec2(0.22, 0.24)) * aspectVec) * 1.55);
  col += vec3(0.065, 0.055, 0.028) * daySun * (1.0 - uSunset) * (1.0 - uNight);

  // Twinkling stars, Milky Way & 3D Astronomical Moon Disc at Night
  col += evalAlpineStars(uv, t, uNight);
  applySkyMoon(col, uv, viewCss, uNight, uMoonPhase, isReflection);

  // ---- 2. Seamless Hand-Painted Studio Ghibli Cumulus Clouds (Drifting BEHIND Distant Hills!) ----
  if (uClouds > 0.01 && uv.y > 0.04 && uv.y < 0.66) {
    float cBandV = clamp((uv.y - 0.08) / 0.52, 0.0, 1.0);
    // Gentle Kazuo Oga cloud drift right-to-left matching the tree breeze!
    float cU = fract(uv.x * 0.54 + flowT * 0.0046 + uSeed * 0.01);
    vec4 clSample = texture(uCloudsTex, vec2(cU, clamp(cBandV, 0.02, 0.98)));

    float cEnv = smoothstep(0.06, 0.20, uv.y) * smoothstep(0.65, 0.46, uv.y);
    float cAlpha = clSample.a * cEnv * clamp(uClouds, 0.0, 1.25);

    // Adaptive desktop icon care: gently part bright clouds behind icon clusters!
    if (!isReflection && uAdaptive >= 0.5) {
      cAlpha *= 1.0 - iconClear * 0.58;
    }

    if (cAlpha > 0.004) {
      float cLum = dot(clSample.rgb, vec3(0.30, 0.55, 0.15));
      float lit = smoothstep(0.26, 0.88, cLum);

      // Seasonally tinted Ghibli cloud highlights & cool shaded undersides
      vec3 cDayLit = mix(vec3(1.00, 0.99, 0.96), vec3(0.96, 0.98, 1.00), uSeasonW.w);
      vec3 cDayShd = vec3(0.66, 0.79, 0.90) * (uSeasonW.x + uSeasonW.y)
                   + vec3(0.72, 0.76, 0.86) * uSeasonW.z
                   + vec3(0.70, 0.78, 0.88) * uSeasonW.w;
      vec3 cDay = mix(cDayShd, cDayLit, lit);

      vec3 cSun = mix(vec3(0.42, 0.32, 0.50), vec3(1.00, 0.81, 0.62), smoothstep(0.22, 0.84, cLum));
      vec3 cNgt = mix(vec3(0.07, 0.14, 0.26), vec3(0.36, 0.50, 0.68), smoothstep(0.28, 0.88, cLum));
      vec3 cloudCol = mix(mix(cDay, cSun, uSunset), cNgt, uNight);

      col = mix(col, cloudCol, clamp(cAlpha * 0.90, 0.0, 0.92));
    }
  }

  // ---- 3. Hand-Painted Kazuo Oga Distant Watercolor Mountain Range (Flush on HORIZON_Y!) ----
  if (uv.y >= 0.0 && uv.y <= HORIZON_Y + 0.003) {
    float mtnV = clamp(uv.y / HORIZON_Y, 0.001, 0.999);
    float texAsp = 16.0 / 9.0;
    float mtnU = uv.x;
    if (aspect < texAsp) {
      mtnU = (uv.x - 0.5) * (aspect / texAsp) + 0.5;
    }
    vec4 mtn = texture(uMtnTex, vec2(clamp(mtnU, 0.001, 0.999), mtnV));

    if (mtn.a > 0.004) {
      vec3 mRaw = mtn.rgb;
      float mLum = dot(mRaw, vec3(0.299, 0.587, 0.114));
      float sunlitSlope = smoothstep(0.34, 0.76, mLum) * smoothstep(-0.08, 0.12, mRaw.g - mRaw.b);

      // Seasonally transform distant watercolor mountain palette cleanly!
      // Spring: fresh airy pastel green-aqua with subtle misty lightness
      vec3 mSpr = mix(mRaw * vec3(0.96, 1.03, 1.04), dayHor, 0.12);
      // Summer: authentic lush Kazuo Oga olive-green & misty teal ridges
      vec3 mSum = mRaw;
      // Autumn: warm amber-russet sunlit slopes & cool slate-violet far valleys
      vec3 mAut = mix(mRaw * vec3(0.92, 0.84, 0.92), mRaw * vec3(1.22, 0.96, 0.68), sunlitSlope * 0.85);
      // Winter: crisp snow-frosted distant peaks & cool slate-pine shoreline!
      float snowCap = smoothstep(0.36, 0.72, mLum) * smoothstep(0.95, 0.58, mtnV);
      vec3 mWin = mix(mRaw * vec3(0.74, 0.84, 0.98) + vec3(0.04, 0.06, 0.10), vec3(0.84, 0.90, 0.96), snowCap * 0.72);

      vec3 mSeas = mSpr * uSeasonW.x + mSum * uSeasonW.y + mAut * uSeasonW.z + mWin * uSeasonW.w;

      // Time-of-day lighting (Alpenglow Sunset & Starlit Night)
      float highPeak = smoothstep(0.38, 0.80, mLum);
      vec3 mSunset = mix(
        mSeas * vec3(0.68, 0.55, 0.76) + vec3(0.025, 0.010, 0.038),
        mSeas * vec3(1.16, 0.80, 0.68) + vec3(0.11, 0.036, 0.018),
        highPeak
      );
      vec3 mNight = mix(
        mSeas * vec3(0.15, 0.25, 0.40) + vec3(0.005, 0.012, 0.028),
        mSeas * vec3(0.30, 0.44, 0.64) + vec3(0.014, 0.028, 0.052),
        highPeak
      );

      vec3 gradedMtn = mix(mix(mSeas, mSunset, uSunset * 0.92), mNight, uNight * 0.94);
      col = mix(col, gradedMtn, mtn.a);
    }
  }

  // ---- 4. Soft Translucent Watercolor Valley Mist Drifting Across Distant Hollows ----
  if (uMist > 0.01 && uv.y > 0.46 && uv.y < HORIZON_Y) {
    float mistBand = smoothstep(0.47, 0.58, uv.y) * smoothstep(HORIZON_Y, HORIZON_Y - 0.038, uv.y);
    float m1 = texN(vec2(uv.x * 1.40 + flowT * 0.011, uv.y * 5.2), 1.0).r;
    float m2 = texN(vec2(uv.x * 2.65 + flowT * 0.018 + 0.37, uv.y * 8.6), 1.0).g;
    float mistDens = smoothstep(0.42, 0.82, m1 * 0.62 + m2 * 0.38) * mistBand * clamp(uMist, 0.0, 1.25);
    vec3 mistCol = mix(mix(dayHor, sunHor, uSunset), vec3(0.18, 0.31, 0.48), uNight);
    col = mix(col, mistCol, mistDens * 0.28);
  }

  // ---- 5. In Reflection Pass ONLY: Include Overhanging Four-Season Tree Canopy! ----
  // So the shimmering pink sakura / emerald / autumn maple / snowy branches reflect live on the rippling lake!
  if (isReflection && uv.y <= HORIZON_Y) {
    float reflKomo = 0.0;
    vec4 tRefl = sampleSeasonalTree(uv, aspect, flowT, reflKomo);
    if (tRefl.a > 0.004) {
      vec3 tCol = gradeTreeColor(tRefl.rgb, uv, aspect, reflKomo);
      col = mix(col, tCol, tRefl.a * 0.92);
    }
  }

  return col;
}

// =========================================================================
// TRUE 3D WORLD-SPACE ALPINE LAKE WAVE HEIGHTFIELD (6-Octave Anisotropic Wind Wavelets)
// Modulated by organic calm wind-slick ("cat's-paw") mirror lanes!
// =========================================================================
float evalWindSlick(vec2 wp, float flowT, float depthZ) {
  vec2 sCoord = vec2(wp.x * 0.012 + flowT * 0.008, wp.y * 0.042 - flowT * 0.014);
  float n1 = texture(uNoise, sCoord * 0.25).r;
  float n2 = texture(uNoise, ROT_B * sCoord * 0.48 + vec2(0.31, 0.67)).g;
  float patchVal = n1 * 0.65 + n2 * 0.35;
  float calmFloor = mix(0.22, 0.52, smoothstep(0.30, 0.85, depthZ));
  return mix(calmFloor, 1.12, smoothstep(0.26, 0.74, patchVal));
}

float evalWaterHeight(vec2 wp, float flowT, float wz, float slick) {
  float att1 = exp(-wz * 0.0009);
  float att2 = exp(-wz * 0.0023);
  float att3 = exp(-wz * 0.0052);
  float att4 = exp(-wz * 0.0110);
  float att5 = exp(-wz * 0.0215);
  float att6 = exp(-wz * 0.0380);

  vec2 wWarp = (texture(uNoise, wp * vec2(0.014, 0.024) + vec2(flowT * 0.008, flowT * 0.010)).rg - 0.5) * 1.45;
  vec2 p = wp + wWarp;

  float h = 0.0;

  float ph1 = dot(p, vec2(0.22, 1.55)) - flowT * 0.90;
  h += (sin(ph1) + 0.20 * sin(ph1 * 2.0 + 0.6)) * 0.40 * att1 * (0.32 + 0.68 * slick);

  float ph2 = dot(p, vec2(-0.68, 2.85)) - flowT * 1.44;
  float w2  = sin(ph2);
  h += (w2 + 0.16 * (1.0 - abs(w2))) * 0.27 * att2 * slick;

  float ph3 = dot(p, vec2(1.18, 4.45)) - flowT * 1.90;
  float w3  = sin(ph3 + texture(uNoise, wp * 0.038).r * 2.5);
  h += w3 * 0.185 * att3 * slick;

  vec2 c4 = vec2(wp.x * 0.10 + flowT * 0.022, wp.y * 0.36 - flowT * 0.11);
  float n4 = texture(uNoise, c4 * 0.45).r - 0.5;
  float ph4 = dot(p, vec2(-1.65, 8.20)) - flowT * 2.70 + n4 * 3.0;
  h += sin(ph4) * 0.112 * att4 * slick;

  vec2 c5 = vec2(wp.x * 0.22 - flowT * 0.036, wp.y * 0.82 - flowT * 0.22);
  float n5 = texture(uNoise, c5 * 0.55).g - 0.5;
  float ph5 = dot(p, vec2(2.40, 15.80)) - flowT * 3.55 + n5 * 3.2;
  h += sin(ph5) * 0.058 * att5 * slick;

  float ph6 = dot(p, vec2(-3.20, 24.50)) - flowT * 4.30 + n5 * 2.6;
  h += sin(ph6) * 0.030 * att6 * slick;

  return h;
}

void main() {
  vec2 viewCss  = uRes / max(0.5, uDpr);
  vec2 pCss     = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / max(0.5, uDpr);
  vec2 screenUv = pCss / max(vec2(1.0), viewCss);
  float aspect  = viewCss.x / max(1.0, viewCss.y);

  // Adaptive Desktop Icon smooth field
  float iconClear = 0.0;
  if (uAdaptive >= 0.5) {
    float iconSdf = sampleField(pCss);
    iconClear = smoothstep(28.0, -36.0, iconSdf);
  }

  vec3 col;

  if (screenUv.y <= HORIZON_Y) {
    // =========================================================================
    // UPPER 68.5%: LIVE SEASONAL GHIBLI SKY + CLOUDS + DISTANT WATERCOLOR HILLS
    // =========================================================================
    col = evalAboveHorizon(screenUv, viewCss, uTime, uFlowTime, iconClear, false);

    // Subtle readability cushion ONLY where desktop icons overlap overly bright clouds/sky
    if (iconClear > 0.004) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float brightSky = smoothstep(0.64, 0.94, lum);
      vec3 calmSky = mix(mix(vec3(0.32, 0.56, 0.78), vec3(0.26, 0.24, 0.42), uSunset), vec3(0.05, 0.10, 0.22), uNight);
      col = mix(col, mix(col * 0.82, calmSky, 0.34), iconClear * brightSky * 0.42);
    }
  } else {
    // =========================================================================
    // LOWER 31.5%: TRUE 3D RAY-PLANE INTERSECTION & PHYSICAL FRESNEL GHIBLI LAKE!
    // =========================================================================
    float dy     = max(0.0014, screenUv.y - HORIZON_Y);
    float depthZ = clamp(dy / (1.0 - HORIZON_Y), 0.0, 1.0);
    float xNorm  = screenUv.x - 0.5;

    float camH = 2.4;
    float wz   = camH / (dy * INV_FOCAL);
    float wx   = xNorm * aspect * wz * INV_FOCAL;
    vec2  wp   = vec2(wx, wz);

    vec3 I = normalize(vec3(xNorm * aspect * INV_FOCAL, -dy * INV_FOCAL, 1.0));
    vec3 V = -I;

    float ripAmp = clamp(uRipple, 0.05, 1.6);
    float slick  = evalWindSlick(wp, uFlowTime, depthZ);

    float epsX = max(0.038, wz * 0.0018);
    float epsZ = max(0.050, wz * 0.0032);
    float h0   = evalWaterHeight(wp, uFlowTime, wz, slick);
    float hx   = evalWaterHeight(wp + vec2(epsX, 0.0), uFlowTime, wz, slick);
    float hz   = evalWaterHeight(wp + vec2(0.0, epsZ), uFlowTime, wz, slick);

    float dhdx = (hx - h0) / epsX;
    float dhdz = (hz - h0) / epsZ;

    // Gentle poetic Ghibli lake ripples: glassy mirror near shore -> silky organic ripples foreground!
    float shoreEase = smoothstep(0.0, 0.14, depthZ);
    float slopeGain = (0.0075 + 0.0175 * pow(depthZ, 0.82)) * ripAmp * (0.18 + 0.82 * shoreEase);
    vec3 N = normalize(vec3(-dhdx * slopeGain * 0.50, 1.0, -dhdz * slopeGain));

    vec3 R = reflect(I, N);
    float multiBounce = 1.0;
    if (R.y < 0.002) {
      R.y = abs(R.y) * 0.38 + 0.002;
      multiBounce = 0.84;
    }
    R = normalize(R);

    float rz = max(0.18, R.z);
    float reflU = clamp(0.5 + (R.x / rz) / (aspect * INV_FOCAL), 0.002, 0.998);
    float reflV = clamp(HORIZON_Y - (R.y / rz) / INV_FOCAL, -0.55, HORIZON_Y - 0.0015);

    vec3 reflCol = evalAboveHorizon(vec2(reflU, reflV), viewCss, uTime, uFlowTime, 0.0, true) * multiBounce;

    // Physical Schlick Fresnel (F0 = 0.02)
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
    float fMix = clamp(fresnel * mix(1.04, 0.92, depthZ), 0.18, 0.96);

    // Seasonally tuned Kazuo Oga luminous lake body color
    vec3 wSpr = mix(vec3(0.20, 0.44, 0.62), vec3(0.13, 0.34, 0.52), depthZ);
    vec3 wSum = mix(vec3(0.14, 0.38, 0.58), vec3(0.09, 0.27, 0.46), depthZ);
    vec3 wAut = mix(vec3(0.16, 0.32, 0.50), vec3(0.10, 0.22, 0.38), depthZ);
    vec3 wWin = mix(vec3(0.24, 0.40, 0.54), vec3(0.15, 0.28, 0.42), depthZ);
    vec3 waterDay = wSpr * uSeasonW.x + wSum * uSeasonW.y + wAut * uSeasonW.z + wWin * uSeasonW.w;
    vec3 waterSun = mix(vec3(0.14, 0.18, 0.32), vec3(0.08, 0.12, 0.24), depthZ);
    vec3 waterNgt = mix(vec3(0.022, 0.056, 0.120), vec3(0.012, 0.032, 0.076), depthZ);
    vec3 waterBody = mix(mix(waterDay, waterSun, uSunset), waterNgt, uNight);

    col = mix(waterBody, reflCol, fMix);

    // True GGX Micro-Facet Specular Sun / Moon Water Glints!
    vec2 lightUv = mix(mix(vec2(0.24, 0.24), vec2(0.26, 0.44), uSunset), uMoonPos.xy, uNight);
    float lElev = max(0.06, (HORIZON_Y - lightUv.y) * INV_FOCAL);
    vec3 L = normalize(vec3((lightUv.x - 0.5) * aspect * INV_FOCAL, lElev, 1.0));
    vec3 H = normalize(L + V);
    float NdotH = max(0.0, dot(N, H));
    float NdotL = max(0.0, dot(N, L));

    float rough = mix(0.044, 0.088, clamp(slick * 0.72 * ripAmp, 0.0, 1.0));
    float a2 = rough * rough;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    float ggxD = a2 / max(0.0001, PI * denom * denom);

    float glintCalm = 1.0 - iconClear * 0.62;
    vec3 specTint = mix(mix(vec3(1.00, 0.99, 0.95), vec3(1.00, 0.80, 0.48), uSunset), vec3(0.84, 0.94, 1.00), uNight);
    float specStr = mix(mix(0.028, 0.090, uSunset), 0.115, uNight);
    col += specTint * clamp(ggxD * NdotL * specStr, 0.0, 1.25) * smoothstep(0.008, 0.09, depthZ) * glintCalm;

    // Delicate crisp distant shoreline meniscus right at HORIZON_Y
    float shoreLine = exp(-pow(dy / 0.0024, 2.0));
    col = mix(col, mix(vec3(0.12, 0.22, 0.30), vec3(0.03, 0.07, 0.14), uNight), shoreLine * 0.32);

    // Gentle adaptive readability cushion ONLY on bright lake mirror patches behind desktop icons
    if (iconClear > 0.004) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float brightLake = smoothstep(0.54, 0.90, lum);
      col = mix(col, mix(col * 0.74, waterBody, 0.40), iconClear * brightLake * 0.44);
    }
  }

  // =========================================================================
  // FOREGROUND PLANE: HERO ANCIENT FOUR-SEASON GHIBLI TREE & MOSSY BANK!
  // Rendered IN FRONT of sky, distant mountains, AND right lake edge for true multi-plane depth!
  // =========================================================================
  float fgKomo = 0.0;
  vec4 fgTree = sampleSeasonalTree(screenUv, aspect, uFlowTime, fgKomo);
  if (fgTree.a > 0.004) {
    vec3 gradedTree = gradeTreeColor(fgTree.rgb, screenUv, aspect, fgKomo);
    col = mix(col, gradedTree, fgTree.a);
  }

  // =========================================================================
  // LIVING AIR PLANE: ARTICULATED SPRING-PHYSICS LEAF SPRIGS + SEASONAL FALLING PETALS / LEAVES / FIREFLIES / SNOW!
  // =========================================================================
  vec4 actor = texture(uActorsTex, screenUv);
  if (actor.a > 0.004) {
    vec3 aCol = clamp(actor.rgb / actor.a, 0.0, 1.0);
    // Detect self-luminous warm chartreuse-gold summer fireflies so they glow vividly at Night!
    float isFirefly = smoothstep(0.32, 0.65, aCol.g - aCol.b) * smoothstep(0.75, 0.96, max(aCol.r, aCol.g)) * uNight;
    // Grade articulated foreground leaf sprigs seamlessly with the exact tree lighting model!
    vec3 treeLit = gradeTreeColor(aCol, screenUv, aspect, fgKomo * 0.6);
    vec4 tBox = getTreeBounds(aspect);
    float inTreeZone = smoothstep(tBox.x - 0.04, tBox.x + 0.04, screenUv.x) * smoothstep(0.76, 0.60, screenUv.y);
    vec3 airLit = mix(aCol, aCol * vec3(1.10, 0.84, 0.72), uSunset * 0.72 * (1.0 - isFirefly));
    airLit = mix(airLit, airLit * vec3(0.42, 0.58, 0.82), uNight * 0.78 * (1.0 - isFirefly));
    vec3 gradedActor = mix(airLit, treeLit, inTreeZone * (1.0 - isFirefly));
    col = mix(col, gradedActor, actor.a);
    if (isFirefly > 0.05) {
      col += aCol * isFirefly * actor.a * 0.35;
    }
  }

  // Whisper-soft Kazuo Oga cold-press watercolor paper grain (authentic warmth, zero plastic sheen!)
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nGrain = texN(pCss + vec2(19.7, 53.1), 0.068);
  float paperTooth = (nPaper.b - 0.5) * 0.62 + (nGrain.b - 0.5) * 0.38;
  col *= 1.0 + paperTooth * 0.014;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
