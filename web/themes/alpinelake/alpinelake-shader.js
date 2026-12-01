/**
 * Alpine Mirror Lake WebGL2 Shader — Studio Ghibli / Kazuo Oga Edition
 * Unified physically-coherent alpine reflection architecture:
 *   1. Real-time atmospheric sky (Crisp Summer Azure -> Radiant Alpenglow Coral Sunset ->
 *      Starlit Alpine Midnight with twinkling stars, soft Milky Way & 3D Astronomical Moon).
 *   2. Seamless hand-painted Studio Ghibli cumulus clouds (uCloudsTex) drifting calmly BEHIND
 *      our razor-clean RGBA pine mountain panorama (uMtnTex) with dynamic directional relighting.
 *   3. Subtle drifting alpine valley mist wisps winding softly through the mountain hollows.
 *   4. True real-time vertically-mirrored Alpine Lake below horizonY (0.685) reflecting the ENTIRE
 *      live sky, drifting clouds, sunlit/moonlit mountains, and 3D Moon through perspective-foreshortened
 *      horizontal alpine breeze ripples, Fresnel lake-blue depth absorption & sunlit/moonlit glitter.
 *   5. Crisp lone kayaker + expanding elliptical paddle ripples, silky V-wake & glowing warm bow
 *      lantern reflection at Sunset/Night (uActorsTex).
 *   6. Gentle Adaptive Desktop Icon care: clouds part softly around icon clusters & bright glints
 *      calm beneath icons so white desktop text stays effortless to read without distorting nature.
 */
export const ALPINELAKE_FS = `#version 300 es
precision highp float;

uniform sampler2D uFA;
uniform sampler2D uFB;
uniform sampler2D uNoise;
uniform sampler2D uMtnTex;
uniform sampler2D uCloudsTex;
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
const float HORIZON_Y = 0.685; // 68.5% sky & layered mountains, 31.5% alpine mirror lake!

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

// Crisp alpine twinkling starfield + delicate diagonal Milky Way dust band at Night
vec3 evalAlpineStars(vec2 uv, float t, float night) {
  if (night < 0.02) return vec3(0.0);
  float skyH = clamp(1.0 - uv.y / HORIZON_Y, 0.0, 1.0);
  if (skyH < 0.04) return vec3(0.0);

  vec3 stars = vec3(0.0);
  // Layer 1: bright alpine stars
  vec2 g1 = uv * vec2(88.0, 52.0);
  vec2 id1 = floor(g1);
  vec2 f1  = fract(g1) - 0.5;
  float h1 = hash21(id1 + 11.3);
  if (h1 > 0.968) {
    vec2 off = (vec2(hash21(id1 + 3.1), hash21(id1 + 7.7)) - 0.5) * 0.62;
    float d  = length(f1 - off);
    float tw = 0.68 + 0.32 * sin(t * (1.8 + fract(h1 * 37.0) * 2.4) + h1 * 90.0);
    float core = exp(-d * d * 95.0) * tw;
    vec3 tint = mix(vec3(0.84, 0.92, 1.00), vec3(1.00, 0.94, 0.82), fract(h1 * 19.0));
    stars += tint * core * 1.05;
  }

  // Layer 2: delicate faint pinpoint star dust
  vec2 g2 = uv * vec2(175.0, 102.0);
  vec2 id2 = floor(g2);
  vec2 f2  = fract(g2) - 0.5;
  float h2 = hash21(id2 + 41.7);
  if (h2 > 0.955) {
    vec2 off = (vec2(hash21(id2 + 5.9), hash21(id2 + 13.3)) - 0.5) * 0.66;
    float d  = length(f2 - off);
    float tw = 0.72 + 0.28 * sin(t * 2.1 + h2 * 70.0);
    stars += vec3(0.76, 0.88, 1.00) * exp(-d * d * 115.0) * tw * 0.58;
  }

  // Soft diagonal Milky Way veil high in the alpine sky
  float mwBand = exp(-pow((uv.x * 0.62 + uv.y * 0.78 - 0.58) / 0.16, 2.0));
  float mwDust = texN(uv * vec2(2.6, 1.8) + vec2(0.14, 0.22), 1.0).r;
  vec3 milky = vec3(0.11, 0.17, 0.28) * mwBand * smoothstep(0.32, 0.80, mwDust) * smoothstep(0.08, 0.42, skyH);

  return (stars + milky) * smoothstep(0.05, 0.32, skyH) * night;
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
  float phaseGlow = mix(0.24, 1.0, pow(max(0.0001, illumFrac), 0.62));

  // Soft poetic moonlit atmospheric halo
  float halo = exp(-dist / (mRad * 3.8)) * 0.22 + exp(-dist / (mRad * 1.45)) * 0.20;
  skyCol += vec3(0.55, 0.76, 0.96) * halo * phaseGlow * night;

  float disc = smoothstep(mRad + 1.6, mRad - 1.2, dist);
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

    vec3 moonLit = mTex.rgb * regolith * relief * vec3(1.04, 1.02, 0.96);
    vec3 earthshine = skyCol * 0.88 + mTex.rgb * vec3(0.045, 0.075, 0.125) + vec3(0.008, 0.018, 0.032);
    vec3 moonCol = mix(earthshine, moonLit, litPhase);
    skyCol = mix(skyCol, moonCol, disc * night * (isReflection ? 0.88 : 0.98));
  }
}

// Unified Above-Horizon Scene Evaluator (Sky + Moon + Stars + Drifting Ghibli Clouds + RGBA Pine Mountains + Valley Mist)
// Evaluated cleanly for BOTH direct sky view AND true real-time rippled alpine lake reflection!
vec3 evalAboveHorizon(vec2 uv, vec2 viewCss, float t, float flowT, float iconClear, bool isReflection) {
  float skyFrac = clamp(uv.y / HORIZON_Y, 0.0, 1.0); // 0 = top zenith, 1 = mountain shoreline

  // ---- 1. Alpine Sky Gradient (Day Azure -> Alpenglow Sunset -> Starlit Midnight) ----
  vec3 dayTop   = vec3(0.325, 0.605, 0.875);
  vec3 dayMid   = vec3(0.555, 0.768, 0.945);
  vec3 dayHor   = vec3(0.795, 0.898, 0.975);
  vec3 daySky   = mix(mix(dayTop, dayMid, smoothstep(0.0, 0.58, skyFrac)), dayHor, smoothstep(0.52, 1.0, skyFrac));

  vec3 sunTop   = vec3(0.145, 0.225, 0.455);
  vec3 sunMid   = vec3(0.565, 0.385, 0.545);
  vec3 sunHor   = vec3(0.992, 0.678, 0.445);
  vec3 sunSky   = mix(mix(sunTop, sunMid, smoothstep(0.0, 0.54, skyFrac)), sunHor, smoothstep(0.46, 1.0, skyFrac));
  // Warm low-sun glow nestled right behind the central-left alpine pass at Sunset!
  vec2 sunAnchor = vec2(0.38, 0.46);
  float sunDist  = length((uv - sunAnchor) * vec2(viewCss.x / max(1.0, viewCss.y), 1.0));
  sunSky += vec3(1.00, 0.76, 0.42) * exp(-sunDist * 2.6) * 0.36;

  vec3 ngtTop   = vec3(0.025, 0.055, 0.142);
  vec3 ngtMid   = vec3(0.055, 0.118, 0.245);
  vec3 ngtHor   = vec3(0.098, 0.195, 0.345);
  vec3 ngtSky   = mix(mix(ngtTop, ngtMid, smoothstep(0.0, 0.60, skyFrac)), ngtHor, smoothstep(0.55, 1.0, skyFrac));

  vec3 col = mix(mix(daySky, sunSky, uSunset), ngtSky, uNight);

  // Subtle sunlit warmth in upper-left/center sky during Day
  float daySun = exp(-length((uv - vec2(0.32, 0.28)) * vec2(1.4, 1.0)) * 1.9);
  col += vec3(0.07, 0.06, 0.03) * daySun * (1.0 - uSunset) * (1.0 - uNight);

  // Twinkling stars & Milky Way + 3D Astronomical Moon Disc at Night
  col += evalAlpineStars(uv, t, uNight);
  applySkyMoon(col, uv, viewCss, uNight, uMoonPhase, isReflection);

  // ---- 2. Seamless Drifting Hand-Painted Studio Ghibli Cumulus Clouds (BEHIND the Mountain Peaks!) ----
  if (uClouds > 0.01 && uv.y > 0.10 && uv.y < 0.64) {
    float cBandV = clamp((uv.y - 0.16) / 0.44, 0.0, 1.0);
    // Gentle airy cloud drift left-to-right across the mountain range
    float cU = fract(uv.x * 0.56 - flowT * 0.0052 + uSeed * 0.01);
    vec4 clSample = texture(uCloudsTex, vec2(cU, clamp(cBandV, 0.02, 0.98)));

    // Soften vertical cloud band fade so tops & bases blend naturally into alpine sky
    float cEnv = smoothstep(0.14, 0.26, uv.y) * smoothstep(0.62, 0.46, uv.y);
    float cAlpha = clSample.a * cEnv * clamp(uClouds, 0.0, 1.25);

    // Adaptive desktop icon care: gently part clouds around icon clusters in direct sky view!
    if (!isReflection && uAdaptive >= 0.5) {
      cAlpha *= 1.0 - iconClear * 0.55;
    }

    if (cAlpha > 0.004) {
      vec3 cRaw = clSample.rgb;
      float cLum = dot(cRaw, vec3(0.30, 0.55, 0.15));

      // Dynamic Ghibli directional relighting for clouds (Day / Alpenglow Sunset / Moonlit Night)
      vec3 cDay = mix(vec3(0.68, 0.80, 0.92), vec3(0.99, 0.98, 0.95), smoothstep(0.28, 0.88, cLum));
      vec3 cSun = mix(vec3(0.46, 0.34, 0.52), vec3(1.00, 0.82, 0.64), smoothstep(0.24, 0.84, cLum));
      vec3 cNgt = mix(vec3(0.08, 0.15, 0.28), vec3(0.38, 0.52, 0.70), smoothstep(0.30, 0.88, cLum));
      vec3 cloudCol = mix(mix(cDay, cSun, uSunset), cNgt, uNight);

      col = mix(col, cloudCol, clamp(cAlpha * 0.88, 0.0, 0.92));
    }
  }

  // ---- 3. Razor-Clean RGBA Hand-Painted Alpine Mountain Range (4 Depth Tiers, Flush on HORIZON_Y!) ----
  const float MTN_TOP = 0.255;
  const float MTN_BOT = HORIZON_Y;
  if (uv.y >= MTN_TOP && uv.y <= MTN_BOT + 0.004) {
    float mtnV = clamp((uv.y - MTN_TOP) / (MTN_BOT - MTN_TOP), 0.0, 1.0);
    // Preserve 16:9 horizontal framing cleanly without stretching mountains on ultrawide/narrow screens
    float texAsp = 16.0 / 9.0;
    float scrAsp = viewCss.x / max(1.0, viewCss.y);
    float mtnU = uv.x;
    if (scrAsp < texAsp) {
      mtnU = (uv.x - 0.5) * (scrAsp / texAsp) + 0.5;
    }
    vec4 mtn = texture(uMtnTex, vec2(clamp(mtnU, 0.002, 0.998), mtnV));

    if (mtn.a > 0.004) {
      vec3 mCol = mtn.rgb;
      float mLum = dot(mCol, vec3(0.28, 0.56, 0.16));

      // True Alpine Alpenglow Sunset: distant pale peaks & sunlit rock faces blush warm rose-gold,
      // while foreground evergreen spruce forests deepen into rich velvety twilight indigo!
      float highPeak = smoothstep(0.42, 0.82, mLum);
      vec3 mSunset = mix(
        mCol * vec3(0.68, 0.58, 0.82) + vec3(0.04, 0.015, 0.055),
        mCol * vec3(1.18, 0.84, 0.74) + vec3(0.14, 0.045, 0.025),
        highPeak
      );

      // Starlit Moonlit Alpine Night: velvety deep blue-slate pine silhouettes + subtle silver moonlight on far snow peaks
      vec3 mNight = mix(
        mCol * vec3(0.16, 0.26, 0.42) + vec3(0.006, 0.014, 0.032),
        mCol * vec3(0.32, 0.46, 0.66) + vec3(0.015, 0.032, 0.058),
        highPeak
      );

      vec3 gradedMtn = mix(mix(mCol, mSunset, uSunset * 0.92), mNight, uNight * 0.94);

      // Delicate atmospheric aerial perspective softening right at the far distant peaks
      float farHaze = smoothstep(0.55, 0.92, mLum) * (1.0 - mtnV) * 0.16;
      vec3 hazeCol = mix(mix(dayHor, sunHor, uSunset), ngtHor, uNight);
      gradedMtn = mix(gradedMtn, hazeCol, farHaze);

      col = mix(col, gradedMtn, mtn.a);
    }
  }

  // ---- 4. Soft Translucent Alpine Valley Mist Drifting Slowly Across Mountain Hollows ----
  if (uMist > 0.01 && uv.y > 0.46 && uv.y < HORIZON_Y) {
    float mistBand = smoothstep(0.47, 0.58, uv.y) * smoothstep(HORIZON_Y, HORIZON_Y - 0.045, uv.y);
    float m1 = texN(vec2(uv.x * 1.45 - flowT * 0.014, uv.y * 5.2), 1.0).r;
    float m2 = texN(vec2(uv.x * 2.75 - flowT * 0.022 + 0.37, uv.y * 8.5), 1.0).g;
    float mistDens = smoothstep(0.40, 0.82, m1 * 0.62 + m2 * 0.38) * mistBand * clamp(uMist, 0.0, 1.3);
    vec3 mistCol = mix(mix(vec3(0.84, 0.91, 0.97), vec3(0.98, 0.78, 0.66), uSunset), vec3(0.22, 0.36, 0.54), uNight);
    col = mix(col, mistCol, mistDens * 0.32);
  }

  return col;
}

void main() {
  vec2 viewCss  = uRes / max(0.5, uDpr);
  vec2 pCss     = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / max(0.5, uDpr);
  vec2 screenUv = pCss / max(vec2(1.0), viewCss);

  // Adaptive Desktop Icon smooth field
  float iconClear = 0.0;
  if (uAdaptive >= 0.5) {
    float iconSdf = sampleField(pCss);
    iconClear = smoothstep(28.0, -36.0, iconSdf);
  }

  vec3 col;

  if (screenUv.y <= HORIZON_Y) {
    // =========================================================================
    // UPPER 68.5%: LIVE SKY + MOON + STARS + DRIFTING CLOUDS + RGBA PINE MOUNTAINS
    // =========================================================================
    col = evalAboveHorizon(screenUv, viewCss, uTime, uFlowTime, iconClear, false);

    // Subtle readability cushion ONLY where desktop icons overlap overly bright clouds/horizon
    if (iconClear > 0.004) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float brightSky = smoothstep(0.62, 0.94, lum);
      vec3 calmSky = mix(mix(vec3(0.28, 0.52, 0.78), vec3(0.26, 0.24, 0.44), uSunset), vec3(0.05, 0.10, 0.22), uNight);
      col = mix(col, mix(col * 0.80, calmSky, 0.36), iconClear * brightSky * 0.45);
    }
  } else {
    // =========================================================================
    // LOWER 31.5%: REAL-TIME PERSPECTIVE-FORESHORTENED ALPINE MIRROR LAKE!
    // =========================================================================
    float depthZ = clamp((screenUv.y - HORIZON_Y) / (1.0 - HORIZON_Y), 0.001, 1.0);

    // Exact perspective foreshortening: razor-fine mirror hairlines near shore -> silky wider ripples foreground!
    float perspY = 1.0 / (depthZ + 0.088);
    float ripAmp = clamp(uRipple, 0.0, 1.6);

    // Multi-scale organic horizontal alpine breeze ripples (100% time-invariant, zero static moire!)
    vec2 rCoordA = vec2(screenUv.x * 5.2 - uFlowTime * 0.028, perspY * 1.45 - uFlowTime * 0.18);
    vec2 rCoordB = vec2(screenUv.x * 11.5 + uFlowTime * 0.042, perspY * 3.10 - uFlowTime * 0.34);
    vec2 rCoordC = vec2(screenUv.x * 23.0 - uFlowTime * 0.065, perspY * 6.40 + uFlowTime * 0.46);

    float nA = texN(rCoordA, 0.16).r - 0.5;
    float nB = texN(rCoordB, 0.18).g - 0.5;
    float nC = texN(rCoordC, 0.20).b - 0.5;

    // Gentle wave facet slope (drives BOTH mirror distortion AND realistic crisp blue horizontal ripple texture!)
    float rippleSlopeY = (nA * 0.56 + nB * 0.32 + nC * 0.18) * ripAmp;
    float rippleSlopeX = (texN(rCoordA + vec2(0.31, 0.17), 0.16).g - 0.5) * 0.65 * ripAmp;

    // Distortion grows naturally with perspective distance from the shoreline
    float distScale = smoothstep(0.0, 0.14, depthZ) * (0.35 + 0.65 * depthZ);
    vec2 reflUv;
    reflUv.x = clamp(screenUv.x + rippleSlopeX * 0.022 * distScale, 0.002, 0.998);
    // Vertical mirror across HORIZON_Y with gentle perspective foreshortening (~1.32x vertical stretch of reflected mountains)
    float mirrorY = HORIZON_Y - (screenUv.y - HORIZON_Y) * 1.28;
    reflUv.y = clamp(mirrorY + rippleSlopeY * 0.072 * distScale, 0.015, HORIZON_Y - 0.002);

    // Sample the EXACT live sky + clouds + mountains + stars + Moon reflected on the lake!
    vec3 reflCol = evalAboveHorizon(reflUv, viewCss, uTime, uFlowTime, 0.0, true);

    // Physical Schlick Fresnel & deep alpine lake absorption (bright mirror near shore -> rich sapphire foreground!)
    vec3 lakeDeepDay = vec3(0.115, 0.365, 0.645);
    vec3 lakeDeepSun = vec3(0.145, 0.205, 0.415);
    vec3 lakeDeepNgt = vec3(0.022, 0.068, 0.155);
    vec3 lakeDeep = mix(mix(lakeDeepDay, lakeDeepSun, uSunset), lakeDeepNgt, uNight);

    // Horizon grazing angle => ~88% reflection; foreground steeper view => blends cleanly with rich alpine blue!
    float fresnel = mix(0.90, 0.54, pow(depthZ, 0.72));
    // Facets tilted slightly toward sky reflect brighter; facets tilted toward viewer show deeper sapphire lake troughs!
    float facetMod = clamp(fresnel + rippleSlopeY * 0.34 * distScale, 0.32, 0.96);
    col = mix(lakeDeep, reflCol, facetMod);

    // Crisp horizontal alpine wind-ripple micro-shading (captures the signature horizontal silver-blue lake texture!)
    float waveBand = sin(perspY * 14.5 - uFlowTime * 1.55 + nA * 5.2) * 0.5 + 0.5;
    float fineBand = smoothstep(0.58, 0.92, waveBand * (0.55 + 0.90 * abs(nB + 0.35)));
    vec3 crestLight = mix(mix(vec3(0.76, 0.90, 1.00), vec3(1.00, 0.78, 0.56), uSunset), vec3(0.42, 0.64, 0.88), uNight);
    float glintCalm = 1.0 - iconClear * 0.55;
    col = mix(col, crestLight, fineBand * (0.14 + 0.14 * depthZ) * ripAmp * glintCalm);

    // Shimmering Sunbeam (Sunset/Day) & Moonbeam (Night) glitter path descending across the lake!
    float lightX = mix(mix(0.36, 0.38, uSunset), uMoonPos.x, uNight);
    float dxLight = abs(screenUv.x - lightX + rippleSlopeX * 0.05);
    float beamSpread = 0.06 + depthZ * 0.20;
    float beamEnv = exp(-pow(dxLight / beamSpread, 2.0)) * smoothstep(0.01, 0.14, depthZ);
    float sparkle = pow(clamp(0.5 + 0.5 * sin(perspY * 22.0 - uFlowTime * 2.4 + nB * 7.5), 0.0, 1.0), 5.0);
    vec3 beamCol = mix(mix(vec3(0.94, 0.98, 1.00), vec3(1.00, 0.82, 0.48), uSunset), vec3(0.84, 0.95, 1.00), uNight);
    float beamGain = mix(mix(0.20, 0.52, uSunset), 0.55, uNight);
    col += beamCol * beamEnv * sparkle * beamGain * (0.45 + 0.55 * ripAmp) * glintCalm;

    // Warm Golden Bow-Lantern Shimmering Water Reflection Column at Sunset & Night!
    if (uKayakPos.z > 0.01) {
      float lx = uKayakPos.x;
      float ly = uKayakPos.y;
      if (screenUv.y > ly - 0.004) {
        float ldy = screenUv.y - ly;
        float ldx = abs(screenUv.x - lx + rippleSlopeX * 0.032);
        float lSpread = 0.0055 + ldy * 0.14;
        float lEnv = exp(-pow(ldx / lSpread, 2.0)) * exp(-ldy / 0.14);
        float lFlicker = 0.62 + 0.38 * sin(perspY * 26.0 - uFlowTime * 3.1 + nB * 6.0);
        col += vec3(1.00, 0.72, 0.28) * lEnv * lFlicker * uKayakPos.z * 0.85;
      }
    }

    // Subtle crisp shoreline contact water-edge line right at HORIZON_Y (separates dark pine bank cleanly from mirror water!)
    float shoreLine = exp(-pow((screenUv.y - HORIZON_Y) / 0.0038, 2.0));
    col = mix(col, mix(vec3(0.14, 0.24, 0.36), vec3(0.05, 0.10, 0.18), uNight), shoreLine * 0.42);

    // Gentle adaptive readability cushion on bright lake patches behind desktop icons
    if (iconClear > 0.004) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float brightLake = smoothstep(0.50, 0.88, lum);
      col = mix(col, mix(col * 0.72, lakeDeep, 0.42), iconClear * brightLake * 0.48);
    }
  }

  // ---- 5. Composite Lone Paddling Kayaker, V-Wake Ripples & Mirrored Boat Reflection (uActorsTex)! ----
  vec4 actor = texture(uActorsTex, screenUv);
  if (actor.a > 0.004) {
    vec3 aCol = clamp(actor.rgb / actor.a, 0.0, 1.0);
    // Preserve warm golden lantern pixels (high red-green, low blue) while mood-grading kayak & wakes!
    float isLantern = smoothstep(0.35, 0.72, aCol.r - aCol.b) * smoothstep(0.65, 0.92, aCol.r);
    vec3 gradedActor = mix(aCol, aCol * vec3(1.06, 0.84, 0.78), uSunset * 0.75 * (1.0 - isLantern));
    gradedActor = mix(gradedActor, gradedActor * vec3(0.55, 0.72, 0.92), uNight * 0.78 * (1.0 - isLantern));
    col = mix(col, gradedActor, actor.a);
  }

  // Signature Scream cold-press watercolor paper tooth finish
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nGrain = texN(pCss + vec2(19.7, 53.1), 0.068);
  float paperTooth = (nPaper.b - 0.5) * 0.65 + (nGrain.b - 0.5) * 0.35;
  col *= 1.0 + paperTooth * 0.018;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
