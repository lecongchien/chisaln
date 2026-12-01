/**
 * Alpine Mirror Lake WebGL2 Shader — Photorealistic DSLR Telephoto & 3D Fresnel Water Edition
 * Physically-grounded optical architecture:
 *   1. Authentic Rayleigh/Mie alpine sky (Crisp Telephoto Azure -> Golden-Rose Alpenglow Sunset ->
 *      Starlit Alpine Midnight with twinkling stars, subtle Milky Way & 3D Astronomical Moon).
 *   2. Volumetric multi-octave sunlit alpine cumulus clouds drifting smoothly BEHIND the real DSLR
 *      mountain panorama (uMtnTex) with Beer-Lambert directional self-shadowing (zero cartoon outlines).
 *   3. 1:1 native-aspect photorealistic Cascade pine mountain panorama (uMtnTex, 1920x704 RGBA) with
 *      physically coherent Day / Alpenglow Sunset / Moonlit Night directional relighting & valley mist.
 *   4. TRUE 3D Ray-Plane Intersection (wx, wz) Alpine Lake below HORIZON_Y (0.654):
 *      - 6-octave anisotropic directional wind-wavelet heightfield with real gravity-capillary dispersion
 *      - Organic calm wind-slick ("cat's-paw") mirror lanes woven naturally through breeze-rippled patches
 *      - Distance-aware pixel-footprint mip attenuation (silky distant water, crisp foreground wavelets)
 *      - Exact 3D surface normal N -> exact reflected ray R = reflect(I, N) sampling live sky/clouds/mountains/Moon
 *      - Physical Schlick Fresnel (F0 = 0.02) blending true mirror reflection with deep cold glacial water
 *      - True GGX micro-facet sun/moon water sparkle glints & normal-perturbed bow lantern reflection column
 *   5. Crisp backlit telephoto lone kayaker, delicate silvery V-wake & elliptical paddle ripples (uActorsTex).
 *   6. Gentle Adaptive Desktop Icon care & clean DSLR photographic filmic tone-mapping + micro-grain.
 */
export const ALPINELAKE_FS = `#version 300 es
precision highp float;

uniform sampler2D uFA;
uniform sampler2D uFB;
uniform sampler2D uNoise;
uniform sampler2D uMtnTex;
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
uniform float uMoonPhase;
uniform vec3 uMoonPos;       // xy = sky moon center in normalized screen UV (0..1), z = radius in CSS px
uniform vec3 uKayakPos;      // xy = kayak bow/center in screen UV, z = lantern glow (0..1)

out vec4 fragColor;

const float PI        = 3.14159265;
const float TAU       = 6.28318530;
const float HORIZON_Y = 0.654; // Exact 1:1 native DSLR aspect lock for 1920x704 mountain panorama!
const float INV_FOCAL = 0.36;  // ~95mm telephoto lens vertical slope ratio (matches DSLR compression!)

const mat2 ROT_A = mat2( 0.80, -0.60,  0.60,  0.80);
const mat2 ROT_B = mat2( 0.94,  0.34, -0.34,  0.94);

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

// Smooth 4-octave billowy non-tiling FBM for soft photorealistic alpine cumulus puffs
float cloudFbm(vec2 p) {
  float v = 0.0;
  float amp = 0.56;
  vec2 q = p;
  for (int i = 0; i < 4; i++) {
    v += texture(uNoise, q).r * amp;
    q = ROT_A * q * 1.98 + vec2(0.173, 0.289);
    amp *= 0.46;
  }
  return v;
}

// Crisp alpine twinkling starfield + delicate diagonal Milky Way dust band at Night
vec3 evalAlpineStars(vec2 uv, float t, float night) {
  if (night < 0.02) return vec3(0.0);
  float skyH = clamp(1.0 - uv.y / HORIZON_Y, 0.0, 1.0);
  if (skyH < 0.04) return vec3(0.0);

  vec3 stars = vec3(0.0);
  vec2 g1 = uv * vec2(92.0, 54.0);
  vec2 id1 = floor(g1);
  vec2 f1  = fract(g1) - 0.5;
  float h1 = hash21(id1 + 11.3);
  if (h1 > 0.966) {
    vec2 off = (vec2(hash21(id1 + 3.1), hash21(id1 + 7.7)) - 0.5) * 0.64;
    float d  = length(f1 - off);
    float tw = 0.72 + 0.28 * sin(t * (1.7 + fract(h1 * 37.0) * 2.2) + h1 * 90.0);
    float core = exp(-d * d * 110.0) * tw;
    vec3 tint = mix(vec3(0.84, 0.92, 1.00), vec3(1.00, 0.94, 0.84), fract(h1 * 19.0));
    stars += tint * core * 0.96;
  }

  vec2 g2 = uv * vec2(185.0, 108.0);
  vec2 id2 = floor(g2);
  vec2 f2  = fract(g2) - 0.5;
  float h2 = hash21(id2 + 41.7);
  if (h2 > 0.952) {
    vec2 off = (vec2(hash21(id2 + 5.9), hash21(id2 + 13.3)) - 0.5) * 0.66;
    float d  = length(f2 - off);
    float tw = 0.76 + 0.24 * sin(t * 2.0 + h2 * 70.0);
    stars += vec3(0.76, 0.88, 1.00) * exp(-d * d * 135.0) * tw * 0.50;
  }

  float mwBand = exp(-pow((uv.x * 0.62 + uv.y * 0.78 - 0.56) / 0.16, 2.0));
  float mwDust = texN(uv * vec2(2.6, 1.8) + vec2(0.14, 0.22), 1.0).r;
  vec3 milky = vec3(0.08, 0.13, 0.22) * mwBand * smoothstep(0.34, 0.82, mwDust) * smoothstep(0.08, 0.42, skyH);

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

  float halo = exp(-dist / (mRad * 4.2)) * 0.18 + exp(-dist / (mRad * 1.55)) * 0.18;
  skyCol += vec3(0.54, 0.74, 0.96) * halo * phaseGlow * night;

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

    vec3 moonLit = mTex.rgb * regolith * relief * vec3(1.02, 1.00, 0.95);
    vec3 earthshine = skyCol * 0.88 + mTex.rgb * vec3(0.042, 0.070, 0.118) + vec3(0.006, 0.015, 0.028);
    vec3 moonCol = mix(earthshine, moonLit, litPhase);
    skyCol = mix(skyCol, moonCol, disc * night * (isReflection ? 0.85 : 0.98));
  }
}

// Soft Realistic Volumetric Fair-Weather Alpine Cumulus Clouds (Zero Cartoon Outlines!)
void applyVolumetricAlpineClouds(inout vec3 col, vec2 uv, float flowT, float iconClear, bool isReflection) {
  if (uClouds < 0.01 || uv.y < 0.06 || uv.y > 0.58) return;

  // Perspective cloud plane forming soft, billowy late-afternoon cumulus puffs above the mountain peaks!
  float bandV = clamp((uv.y - 0.10) / 0.44, 0.0, 1.0);
  float cloudPersp = 0.72 + bandV * 0.68;
  vec2 cUv = vec2(uv.x * 0.62 * cloudPersp - flowT * 0.0038 + uSeed * 0.013, bandV * 1.42);

  // Subtle organic wind billow warp (preserves rounded cumulus domes!)
  vec2 warp = vec2(
    texture(uNoise, cUv * 0.55 + vec2(0.11, 0.27)).r - 0.5,
    texture(uNoise, cUv * 0.55 + vec2(0.57, 0.19)).g - 0.5
  ) * 0.11;

  float baseFbm = cloudFbm(cUv + warp);
  float detail  = cloudFbm(cUv * 2.25 + warp * 1.2 - vec2(flowT * 0.0020, 0.0));
  float shape   = baseFbm * 0.82 + detail * 0.18;

  // Favor natural cumulus belt hovering just above the alpine peaks (matching DSLR telephoto photography!)
  float bandEnv = smoothstep(0.08, 0.25, uv.y) * smoothstep(0.56, 0.34, uv.y);
  float valleyPref = 0.82 + 0.18 * exp(-pow((uv.x - 0.50) / 0.36, 2.0));
  float coverage = mix(0.60, 0.40, clamp(uClouds, 0.0, 1.25));
  float rawDens = smoothstep(coverage, coverage + 0.18, shape * (0.65 + 0.45 * bandEnv)) * bandEnv * valleyPref;

  if (!isReflection && uAdaptive >= 0.5) {
    rawDens *= 1.0 - iconClear * 0.60;
  }

  float alpha = clamp(rawDens * 0.90 * clamp(uClouds * 1.15, 0.0, 1.15), 0.0, 0.92);
  if (alpha < 0.003) return;

  // Beer-Lambert directional sun self-shadowing (creamy sunlit upper puffs + soft cool flat undersides!)
  vec2 sunStep = vec2(-0.020, -0.056);
  float densSun = cloudFbm(cUv + warp + sunStep) * 0.82 + detail * 0.18;
  float shadowDepth = clamp((densSun - shape) * 4.4 + bandV * 0.38, 0.0, 1.0);
  float directLight = exp(-shadowDepth * 2.35);
  float silverRim = smoothstep(0.06, 0.42, alpha) * (1.0 - smoothstep(0.45, 0.88, alpha)) * 0.22;

  // Photorealistic cumulus lighting palette (Day / Golden Alpenglow / Moonlit Night)
  vec3 cDayLit = vec3(1.00, 0.99, 0.96);
  vec3 cDayShd = vec3(0.70, 0.78, 0.86);
  vec3 cDay = mix(cDayShd, cDayLit, clamp(directLight + silverRim, 0.0, 1.0));

  vec3 cSunLit = vec3(1.00, 0.79, 0.60);
  vec3 cSunShd = vec3(0.34, 0.28, 0.43);
  vec3 cSun = mix(cSunShd, cSunLit, clamp(directLight * 1.10 + silverRim * 1.2, 0.0, 1.0));

  vec3 cNgtLit = vec3(0.28, 0.40, 0.56);
  vec3 cNgtShd = vec3(0.06, 0.11, 0.20);
  vec3 cNgt = mix(cNgtShd, cNgtLit, clamp(directLight + silverRim * 0.7, 0.0, 1.0));

  vec3 cloudCol = mix(mix(cDay, cSun, uSunset), cNgt, uNight);
  col = mix(col, cloudCol, alpha);
}

// Unified Above-Horizon Scene Evaluator (Rayleigh/Mie Sky + Moon + Stars + Volumetric Clouds + DSLR Mountains + Mist)
vec3 evalAboveHorizon(vec2 uv, vec2 viewCss, float t, float flowT, float iconClear, bool isReflection) {
  float skyFrac = clamp(uv.y / HORIZON_Y, 0.0, 1.0);
  // Support reflected rays pointing higher than top of screen (deep natural zenith blue)
  float zenithExtra = clamp(-uv.y * 1.5, 0.0, 1.0);

  // ---- 1. Natural Telephoto Rayleigh/Mie Alpine Sky Gradient ----
  vec3 dayZen = vec3(0.295, 0.535, 0.785);
  vec3 dayTop = vec3(0.425, 0.655, 0.855);
  vec3 dayMid = vec3(0.665, 0.812, 0.915);
  vec3 dayHor = vec3(0.835, 0.906, 0.948);
  vec3 daySky = mix(mix(dayTop, dayMid, smoothstep(0.0, 0.58, skyFrac)), dayHor, smoothstep(0.50, 1.0, skyFrac));
  daySky = mix(daySky, dayZen, zenithExtra);

  vec3 sunZen = vec3(0.095, 0.155, 0.345);
  vec3 sunTop = vec3(0.155, 0.235, 0.450);
  vec3 sunMid = vec3(0.515, 0.365, 0.495);
  vec3 sunHor = vec3(0.965, 0.625, 0.405);
  vec3 sunSky = mix(mix(sunTop, sunMid, smoothstep(0.0, 0.54, skyFrac)), sunHor, smoothstep(0.45, 1.0, skyFrac));
  sunSky = mix(sunSky, sunZen, zenithExtra);

  // Warm Mie solar aureole positioned left-center matching the real sunlit faces of our DSLR mountain plate!
  vec2 aspectVec = vec2(viewCss.x / max(1.0, viewCss.y), 1.0);
  float sunDist  = length((uv - vec2(0.32, 0.42)) * aspectVec);
  sunSky += vec3(1.00, 0.72, 0.42) * exp(-sunDist * 2.5) * 0.32;

  vec3 ngtZen = vec3(0.015, 0.036, 0.096);
  vec3 ngtTop = vec3(0.024, 0.054, 0.132);
  vec3 ngtMid = vec3(0.046, 0.100, 0.210);
  vec3 ngtHor = vec3(0.082, 0.162, 0.292);
  vec3 ngtSky = mix(mix(ngtTop, ngtMid, smoothstep(0.0, 0.60, skyFrac)), ngtHor, smoothstep(0.55, 1.0, skyFrac));
  ngtSky = mix(ngtSky, ngtZen, zenithExtra);

  vec3 col = mix(mix(daySky, sunSky, uSunset), ngtSky, uNight);

  // Subtle warm daytime Mie scatter in upper-left sky matching the real DSLR sunlit spruce & crags
  float daySun = exp(-length((uv - vec2(0.24, 0.20)) * aspectVec) * 1.45);
  col += vec3(0.055, 0.048, 0.025) * daySun * (1.0 - uSunset) * (1.0 - uNight);

  // Twinkling stars, Milky Way & 3D Astronomical Moon Disc at Night
  col += evalAlpineStars(uv, t, uNight);
  applySkyMoon(col, uv, viewCss, uNight, uMoonPhase, isReflection);

  // ---- 2. Realistic Volumetric Alpine Cumulus Clouds (Floating Cleanly BEHIND the DSLR Mountains!) ----
  applyVolumetricAlpineClouds(col, uv, flowT, iconClear, isReflection);

  // ---- 3. 1:1 Native-Aspect Photorealistic DSLR Pine Mountain Panorama (Flush on HORIZON_Y!) ----
  if (uv.y >= 0.0 && uv.y <= HORIZON_Y + 0.002) {
    float mtnV = clamp(uv.y / HORIZON_Y, 0.001, 0.999);
    // Preserve exact 16:9 DSLR telephoto proportions without squashing pine trees on narrow/ultrawide monitors
    float texAsp = 16.0 / 9.0;
    float scrAsp = viewCss.x / max(1.0, viewCss.y);
    float mtnU = uv.x;
    if (scrAsp < texAsp) {
      mtnU = (uv.x - 0.5) * (scrAsp / texAsp) + 0.5;
    }
    vec4 mtn = texture(uMtnTex, vec2(clamp(mtnU, 0.001, 0.999), mtnV));

    if (mtn.a > 0.004) {
      vec3 mCol = mtn.rgb;
      float mLum = dot(mCol, vec3(0.299, 0.587, 0.114));
      // Identify naturally sunlit rock crags & warm golden spruce crowns vs cool shadowed evergreens
      float warmSunlit = smoothstep(-0.04, 0.12, mCol.r - mCol.b) * smoothstep(0.24, 0.68, mLum);
      float farBlueHaze = smoothstep(0.04, 0.18, mCol.b - mCol.r) * smoothstep(0.32, 0.72, mLum);

      // Authentic Alpenglow Sunset relighting: warm rose-amber sun catches the real lit crags & pine crowns,
      // while shadowed conifer slopes deepen into rich photographic alpine twilight blue-violet!
      vec3 mSunBase = mCol * vec3(0.72, 0.56, 0.68) + vec3(0.018, 0.008, 0.028);
      vec3 mSunPeak = mCol * vec3(1.18, 0.78, 0.66) + vec3(0.095, 0.028, 0.012);
      vec3 mSunHaze = mix(mSunBase, sunHor * 0.74, farBlueHaze * 0.42);
      vec3 mSunset  = mix(mSunHaze, mSunPeak, clamp(warmSunlit * 1.15, 0.0, 1.0));

      // Authentic Moonlit Alpine Night: crisp deep pine silhouettes + cool silver moonlight on distant ridges
      vec3 mNight = mix(
        mCol * vec3(0.15, 0.24, 0.38) + vec3(0.004, 0.010, 0.024),
        mCol * vec3(0.28, 0.42, 0.62) + vec3(0.010, 0.024, 0.046),
        clamp(warmSunlit * 0.65 + farBlueHaze * 0.75, 0.0, 1.0)
      );

      vec3 gradedMtn = mix(mix(mCol, mSunset, uSunset * 0.94), mNight, uNight * 0.95);
      col = mix(col, gradedMtn, mtn.a);
    }
  }

  // ---- 4. Delicate Gossamer Alpine Valley Mist Drifting Slowly Across Mountain Hollows ----
  if (uMist > 0.01 && uv.y > 0.46 && uv.y < HORIZON_Y) {
    float mistBand = smoothstep(0.47, 0.57, uv.y) * smoothstep(HORIZON_Y, HORIZON_Y - 0.032, uv.y);
    // Concentrate softly in the central mountain valley corridor rather than hiding dark foreground trees
    float valleyEnv = 0.45 + 0.55 * exp(-pow((uv.x - 0.47) / 0.34, 2.0));
    float m1 = texN(vec2(uv.x * 1.35 - flowT * 0.010, uv.y * 5.5), 1.0).r;
    float m2 = texN(vec2(uv.x * 2.55 - flowT * 0.017 + 0.37, uv.y * 9.0), 1.0).g;
    float mistDens = smoothstep(0.44, 0.84, m1 * 0.62 + m2 * 0.38) * mistBand * valleyEnv * clamp(uMist, 0.0, 1.25);
    vec3 mistCol = mix(mix(vec3(0.84, 0.90, 0.95), vec3(0.95, 0.72, 0.58), uSunset), vec3(0.18, 0.31, 0.48), uNight);
    col = mix(col, mistCol, mistDens * 0.24);
  }

  return col;
}

// =========================================================================
// TRUE 3D WORLD-SPACE ALPINE LAKE WAVE HEIGHTFIELD (6-Octave Anisotropic Wind Wavelets)
// Modulated by organic calm wind-slick ("cat's-paw") mirror lanes!
// =========================================================================
float evalWindSlick(vec2 wp, float flowT, float depthZ) {
  // Real alpine lakes have silky glassy calm bands near the distant shore & mid-lake,
  // opening naturally into continuous fine interlocking telephoto ripples in the foreground!
  vec2 sCoord = vec2(wp.x * 0.012 - flowT * 0.008, wp.y * 0.042 - flowT * 0.014);
  float n1 = texture(uNoise, sCoord * 0.25).r;
  float n2 = texture(uNoise, ROT_B * sCoord * 0.48 + vec2(0.31, 0.67)).g;
  float patchVal = n1 * 0.65 + n2 * 0.35;
  // Smooth natural range: glassy calm streaks (0.28 mid-lake -> 0.55 foreground) to crisp breeze patches (1.16)
  float calmFloor = mix(0.24, 0.56, smoothstep(0.30, 0.85, depthZ));
  return mix(calmFloor, 1.16, smoothstep(0.26, 0.74, patchVal));
}

float evalWaterHeight(vec2 wp, float flowT, float wz, float slick) {
  // Distance pixel-footprint mip attenuation tuned for camH = 2.4m telephoto perspective!
  float att1 = exp(-wz * 0.0009);
  float att2 = exp(-wz * 0.0023);
  float att3 = exp(-wz * 0.0052);
  float att4 = exp(-wz * 0.0110);
  float att5 = exp(-wz * 0.0215);
  float att6 = exp(-wz * 0.0380);

  // Subtle organic domain warp so crests interlock like real short-crested lake chop (never robotic bars!)
  vec2 wWarp = (texture(uNoise, wp * vec2(0.014, 0.024) + vec2(-flowT * 0.008, flowT * 0.010)).rg - 0.5) * 1.45;
  vec2 p = wp + wWarp;

  float h = 0.0;

  // Octave 1: Long gentle alpine lake swell (persists softly even inside calm mirror lanes!)
  float ph1 = dot(p, vec2(0.22, 1.55)) - flowT * 0.92;
  h += (sin(ph1) + 0.20 * sin(ph1 * 2.0 + 0.6)) * 0.40 * att1 * (0.32 + 0.68 * slick);

  // Octave 2: Cross-angled primary gravity breeze wavelets (~+14 deg)
  float ph2 = dot(p, vec2(-0.68, 2.85)) - flowT * 1.48;
  float w2  = sin(ph2);
  h += (w2 + 0.16 * (1.0 - abs(w2))) * 0.27 * att2 * slick;

  // Octave 3: Interlocking opposing breeze wavelets (~-18 deg) creating authentic diamond facets!
  float ph3 = dot(p, vec2(1.18, 4.45)) - flowT * 1.95;
  float w3  = sin(ph3 + texture(uNoise, wp * 0.038).r * 2.5);
  h += w3 * 0.185 * att3 * slick;

  // Octave 4: Medium capillary ripples (signature telephoto horizontal water texture!)
  vec2 c4 = vec2(wp.x * 0.10 - flowT * 0.022, wp.y * 0.36 - flowT * 0.11);
  float n4 = texture(uNoise, c4 * 0.45).r - 0.5;
  float ph4 = dot(p, vec2(-1.65, 8.20)) - flowT * 2.75 + n4 * 3.0;
  h += sin(ph4) * 0.112 * att4 * slick;

  // Octave 5: Crisp high-frequency wind micro-ripples in mid-to-foreground (~18 fine ripples in lower 10%!)
  vec2 c5 = vec2(wp.x * 0.22 + flowT * 0.036, wp.y * 0.82 - flowT * 0.22);
  float n5 = texture(uNoise, c5 * 0.55).g - 0.5;
  float ph5 = dot(p, vec2(2.40, 15.80)) - flowT * 3.65 + n5 * 3.2;
  h += sin(ph5) * 0.058 * att5 * slick;

  // Octave 6: Analytic micro-capillary foreground shimmer (C-infinity smooth normals, zero texel stairstepping!)
  float ph6 = dot(p, vec2(-3.20, 24.50)) - flowT * 4.45 + n5 * 2.6;
  h += sin(ph6) * 0.030 * att6 * slick;

  return h;
}

// Filmic tone-curve preserving realistic DSLR highlight rolloff & crisp midtone micro-contrast
vec3 filmicGrade(vec3 x) {
  vec3 a = max(vec3(0.0), x);
  // Subtle S-curve & highlight shoulder (keeps authentic photography natural without crushing blacks)
  vec3 num = a * (2.51 * a + 0.03);
  vec3 den = a * (2.43 * a + 0.59) + 0.14;
  vec3 aces = clamp(num / den, 0.0, 1.0);
  // Blend 28% ACES shoulder into natural linear photography so sunlit peaks & clouds stay lifelike!
  return mix(clamp(x, 0.0, 1.0), aces, 0.24);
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
    // UPPER 65.4%: LIVE RAYLEIGH SKY + VOLUMETRIC CLOUDS + REAL DSLR PINE MOUNTAINS
    // =========================================================================
    col = evalAboveHorizon(screenUv, viewCss, uTime, uFlowTime, iconClear, false);

    // Subtle readability cushion ONLY where desktop icons overlap overly bright clouds/horizon
    if (iconClear > 0.004) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float brightSky = smoothstep(0.64, 0.94, lum);
      vec3 calmSky = mix(mix(vec3(0.30, 0.52, 0.74), vec3(0.24, 0.22, 0.40), uSunset), vec3(0.04, 0.09, 0.20), uNight);
      col = mix(col, mix(col * 0.82, calmSky, 0.34), iconClear * brightSky * 0.42);
    }
  } else {
    // =========================================================================
    // LOWER 34.6%: TRUE 3D RAY-PLANE INTERSECTION & PHYSICAL FRESNEL ALPINE LAKE!
    // =========================================================================
    float dy     = max(0.0014, screenUv.y - HORIZON_Y);
    float depthZ = clamp(dy / (1.0 - HORIZON_Y), 0.0, 1.0);
    float xNorm  = screenUv.x - 0.5;

    // 1. Exact 3D Camera Ray I intersecting flat world water plane y = 0 (camera 2.4m above alpine shoreline!)
    float camH = 2.4;
    float wz   = camH / (dy * INV_FOCAL);           // true world distance in meters (~600m shore -> ~19m foreground!)
    float wx   = xNorm * aspect * wz * INV_FOCAL;   // true lateral world coordinate in meters!
    vec2  wp   = vec2(wx, wz);

    vec3 I = normalize(vec3(xNorm * aspect * INV_FOCAL, -dy * INV_FOCAL, 1.0));
    vec3 V = -I;

    // 2. Evaluate 6-Octave Anisotropic Wind Wavelets + Organic Calm Mirror Slicks
    float ripAmp = clamp(uRipple, 0.05, 1.6);
    float slick  = evalWindSlick(wp, uFlowTime, depthZ);

    // Nyquist-safe pixel-footprint finite difference step (zero aliasing near shore, razor crisp foreground!)
    float epsX = max(0.038, wz * 0.0018);
    float epsZ = max(0.050, wz * 0.0032);
    float h0   = evalWaterHeight(wp, uFlowTime, wz, slick);
    float hx   = evalWaterHeight(wp + vec2(epsX, 0.0), uFlowTime, wz, slick);
    float hz   = evalWaterHeight(wp + vec2(0.0, epsZ), uFlowTime, wz, slick);

    float dhdx = (hx - h0) / epsX;
    float dhdz = (hz - h0) / epsZ;

    // Real physical alpine capillary wave slopes: silky glassy mirror near pine shore -> crisp ripples mid/foreground!
    float shoreEase = smoothstep(0.0, 0.14, depthZ);
    float slopeGain = (0.0085 + 0.0195 * pow(depthZ, 0.82)) * ripAmp * (0.20 + 0.80 * shoreEase);
    vec3 N = normalize(vec3(-dhdx * slopeGain * 0.52, 1.0, -dhdz * slopeGain));

    // 3. Exact 3D Optical Reflection Ray R = reflect(I, N)
    vec3 R = reflect(I, N);
    float multiBounce = 1.0;
    if (R.y < 0.002) {
      // Steep front-facing micro-facets undergo realistic dark water-trough secondary bounce!
      R.y = abs(R.y) * 0.38 + 0.002;
      multiBounce = 0.82;
    }
    R = normalize(R);

    // Project reflected 3D ray R cleanly back to live above-horizon sky/cloud/mountain UV!
    float rz = max(0.18, R.z);
    float reflU = clamp(0.5 + (R.x / rz) / (aspect * INV_FOCAL), 0.002, 0.998);
    float reflV = clamp(HORIZON_Y - (R.y / rz) / INV_FOCAL, -0.55, HORIZON_Y - 0.0015);

    vec3 reflCol = evalAboveHorizon(vec2(reflU, reflV), viewCss, uTime, uFlowTime, 0.0, true) * multiBounce;

    // 4. Exact Physical Schlick Fresnel (n = 1.333 -> F0 = 0.02!)
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
    // Natural grazing mirror reflection near shore blending cleanly into cold glacial lake water in foreground!
    float fMix = clamp(fresnel * mix(1.04, 0.94, depthZ), 0.12, 0.96);

    // Authentic cold deep glacial alpine lake water body scattering (steel-sapphire depth + sky skylight bounce)
    vec3 waterDay = mix(vec3(0.125, 0.275, 0.425), vec3(0.085, 0.215, 0.365), depthZ);
    vec3 waterSun = mix(vec3(0.115, 0.155, 0.275), vec3(0.068, 0.102, 0.205), depthZ);
    vec3 waterNgt = mix(vec3(0.018, 0.048, 0.105), vec3(0.010, 0.028, 0.068), depthZ);
    vec3 waterBody = mix(mix(waterDay, waterSun, uSunset), waterNgt, uNight);

    // Subtle upward subsurface scatter on sunlit front-facing wave crests during Day/Sunset
    float sss = pow(clamp(1.0 - NdotV, 0.0, 1.0), 2.5) * max(0.0, -dhdz) * 0.18 * (1.0 - uNight);
    waterBody += vec3(0.05, 0.14, 0.20) * sss * (1.0 - uSunset * 0.5);

    col = mix(waterBody, reflCol, fMix);

    // 5. True GGX Micro-Facet Specular Sun / Moon Water Glints!
    // Match exact sun position (left-center in Day/Sunset) or exact live 3D Moon anchor at Night!
    vec2 lightUv = mix(mix(vec2(0.32, 0.24), vec2(0.32, 0.42), uSunset), uMoonPos.xy, uNight);
    float lElev = max(0.06, (HORIZON_Y - lightUv.y) * INV_FOCAL);
    vec3 L = normalize(vec3((lightUv.x - 0.5) * aspect * INV_FOCAL, lElev, 1.0));
    vec3 H = normalize(L + V);
    float NdotH = max(0.0, dot(N, H));
    float NdotL = max(0.0, dot(N, L));

    float rough = mix(0.042, 0.085, clamp(slick * 0.72 * ripAmp, 0.0, 1.0));
    float a2 = rough * rough;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    float ggxD = a2 / max(0.0001, PI * denom * denom);

    float glintCalm = 1.0 - iconClear * 0.62;
    vec3 specTint = mix(mix(vec3(1.00, 0.99, 0.96), vec3(1.00, 0.78, 0.46), uSunset), vec3(0.84, 0.93, 1.00), uNight);
    float specStr = mix(mix(0.032, 0.095, uSunset), 0.115, uNight);
    vec3 specular = specTint * clamp(ggxD * NdotL * specStr, 0.0, 1.35) * smoothstep(0.008, 0.09, depthZ) * glintCalm;
    col += specular;

    // 6. Warm Golden Bow-Lantern Rippled Reflection Column at Sunset & Night (Perturbed by real 3D Normal N!)
    if (uKayakPos.z > 0.01) {
      float lx = uKayakPos.x;
      float ly = uKayakPos.y;
      if (screenUv.y > ly - 0.003) {
        float ldy = screenUv.y - ly;
        float ldx = abs(screenUv.x - lx + N.x * 0.16);
        float lSpread = 0.0042 + ldy * 0.11;
        float lEnv = exp(-pow(ldx / lSpread, 2.0)) * exp(-ldy / 0.13);
        // Real 3D wave normal modulation makes lantern shimmer break into organic horizontal light bars!
        float lFacet = clamp(0.45 + 1.45 * max(0.0, N.z * 3.8 + 0.35), 0.15, 1.45);
        col += vec3(1.00, 0.68, 0.24) * lEnv * lFacet * uKayakPos.z * 0.82;
      }
    }

    // 7. Delicate Crisp Natural Shoreline Contact Shadow & Distant Mist Veil right at HORIZON_Y
    float shoreLine = exp(-pow(dy / 0.0022, 2.0));
    col = mix(col, mix(vec3(0.10, 0.18, 0.26), vec3(0.03, 0.07, 0.14), uNight), shoreLine * 0.38);

    // Subtle aerial perspective lightening on the farthest 2% water strip meeting the distant valley
    float farWaterHaze = exp(-dy / 0.012) * 0.14;
    vec3 farHazeCol = mix(mix(vec3(0.76, 0.86, 0.93), vec3(0.88, 0.62, 0.46), uSunset), vec3(0.08, 0.15, 0.27), uNight);
    col = mix(col, farHazeCol, farWaterHaze);

    // Gentle adaptive readability cushion ONLY on bright lake mirror patches behind desktop icons
    if (iconClear > 0.004) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float brightLake = smoothstep(0.54, 0.90, lum);
      col = mix(col, mix(col * 0.74, waterBody, 0.38), iconClear * brightLake * 0.45);
    }
  }

  // ---- 5. Composite Lone Backlit Kayaker, Delicate V-Wake & Rippled Boat Reflection (uActorsTex)! ----
  vec4 actor = texture(uActorsTex, screenUv);
  if (actor.a > 0.004) {
    vec3 aCol = clamp(actor.rgb / actor.a, 0.0, 1.0);
    float isLantern = smoothstep(0.35, 0.72, aCol.r - aCol.b) * smoothstep(0.65, 0.92, aCol.r);
    // Subtle atmospheric telephoto haze blending the distant dark silhouette naturally into the lake air!
    vec3 airHaze = mix(mix(vec3(0.56, 0.70, 0.82), vec3(0.64, 0.46, 0.44), uSunset), vec3(0.06, 0.12, 0.22), uNight);
    vec3 gradedActor = mix(aCol, airHaze, 0.14 * (1.0 - isLantern));
    gradedActor = mix(gradedActor, gradedActor * vec3(1.06, 0.84, 0.76), uSunset * 0.65 * (1.0 - isLantern));
    gradedActor = mix(gradedActor, gradedActor * vec3(0.48, 0.66, 0.88), uNight * 0.75 * (1.0 - isLantern));
    col = mix(col, gradedActor, actor.a);
  }

  // Natural DSLR photographic filmic rolloff + ultra-subtle optical sensor micro-grain (zero banding, zero plastic!)
  col = filmicGrade(col);
  float grain = (hash21(gl_FragCoord.xy + fract(uTime * 0.37) * 17.0) - 0.5) * 0.011;
  col += grain;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
