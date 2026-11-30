/**
 * Jade Wave & Dolphins WebGL2 Shader — Authentic Studio Ghibli / Ponyo Matte Gouache Edition
 * Animates our hand-painted 1920x1080 Kazuo Oga / Studio Ghibli ocean barrel wave (`uPlateTex`)
 * with zero static-photo stiffness and zero plastic CGI glare:
 *   1. Aspect-preserving 16:9 full-bleed viewport-cover plate sampling (zero distortion across any aspect!).
 *   2. Upper Prussian-Blue Sea: gentle horizontal liquid wave drift, matte painted gouache water-sparkles,
 *      and vertically-mirrored 3D Astronomical Moon Reflection & glitter track in Night mode.
 *   3. Translucent Backlit Jade-Emerald Barrel Wave:
 *      - Organic slow wave-wall breathing undulation (smoothly anchored at edges).
 *      - Dual-phase upward-rising glass-sheet flowmap advection (water visibly rises UP the concave face
 *        into the curling crest — true barrel wave kinematics!).
 *      - Soft backlit emerald subsurface light striations & sunlight caustics pulsing inside the wave wall.
 *   4. True 3D Translucent Dolphin Compositing (`uUnderTex` submerged inside the jade glass wall with
 *      water refraction & backlit emerald glazing + `uOverTex` breaching dolphin & windswept spindrift).
 *   5. Adaptive Desktop Icon Contrast Shield: gently calms bright spindrift/foam glare beneath icons
 *      so white icon labels stay 10/10 readable without breaking the natural ocean horizon.
 *   6. Harmonious Studio Ghibli Day · Shinkai Amber-Jade Sunset · Moonlit Bioluminescent Night grading!
 */
export const JADEWAVE_FS = `#version 300 es
precision highp float;

uniform sampler2D uFA;
uniform sampler2D uFB;
uniform sampler2D uNoise;
uniform sampler2D uPlateTex;
uniform sampler2D uUnderTex;
uniform sampler2D uOverTex;
uniform sampler2D uMoonTex;

uniform vec2 uRes;
uniform vec2 uGrid;
uniform float uStep;
uniform float uDpr;
uniform float uMix;
uniform float uTime;
uniform float uWaveTime;
uniform float uAdaptive;
uniform float uSpray;
uniform float uBiolum;
uniform float uSeed;
uniform float uSunset;
uniform float uNight;
uniform float uMoonPhase;
uniform vec3 uMoonPos;

out vec4 fragColor;

const vec2 LIGHT = vec2(-0.55, -0.83);
const float PI   = 3.14159265;
const float TAU  = 6.28318530;

vec4 texN(vec2 p, float scale) {
  return texture(uNoise, p * scale);
}

float sampleField(vec2 pCss) {
  vec2 uv = (pCss / uStep + 0.5) / uGrid;
  float a = textureLod(uFA, uv, 0.0).r;
  float b = textureLod(uFB, uv, 0.0).r;
  return mix(a, b, uMix);
}

// 1:1 aspect-preserving 16:9 viewport-cover UV mapping (matches jadewave-actors.js!)
vec2 screenToPlateUv(vec2 screenUv, vec2 viewCss) {
  float texAsp = 16.0 / 9.0;
  float scrAsp = viewCss.x / max(1.0, viewCss.y);
  vec2 uv = screenUv;
  if (scrAsp > texAsp) {
    float sc = texAsp / scrAsp;
    uv.y = (uv.y - 0.5) * sc + 0.5;
  } else {
    float sc = scrAsp / texAsp;
    uv.x = (uv.x - 0.5) * sc + 0.5;
  }
  return uv;
}

// Exact smooth crest profile v_crest(u) of our painted jadewave-plate.webp curling wave!
float evalWaveCrestV(float u) {
  // Left crest around 0.38 -> arching high peak ~0.355 at u=0.47 -> gentle slope down to ~0.445 at right edge
  float arch = -0.055 * exp(-pow((u - 0.44) / 0.24, 2.0));
  float slope = mix(0.395, 0.448, smoothstep(0.05, 0.96, u));
  return slope + arch;
}

// Exact smooth bottom whitewater foam boundary v_foam(u) of jadewave-plate.webp
float evalFoamLineV(float u) {
  return 0.778 + 0.014 * sin(u * 6.2 + 0.5) - 0.018 * smoothstep(0.0, 0.20, 0.20 - u);
}

// Harmonious Studio Ghibli Day -> Shinkai Golden Amber-Jade Sunset -> Moonlit Bioluminescent Night grading!
vec3 gradeOceanPlate(vec3 c, float barrelMask, float foamMask, float upperMask) {
  float lum = dot(c, vec3(0.28, 0.56, 0.16));

  // Sunset: deep twilight indigo ocean, glowing golden-amber-emerald backlit wave wall, coral-peach mist & foam!
  vec3 sunUpper  = c * vec3(0.84, 0.72, 1.06) + vec3(0.06, 0.01, 0.07) * (1.0 - lum);
  vec3 sunBarrel = c * vec3(1.16, 0.95, 0.72) + vec3(0.11, 0.05, 0.01) * smoothstep(0.25, 0.75, c.g);
  vec3 sunFoam   = c * vec3(1.03, 0.87, 0.79) + vec3(0.04, 0.015, 0.01);
  vec3 sunsetCol = mix(mix(sunUpper, sunBarrel, barrelMask), sunFoam, foamMask * 0.88);
  // Warm rose-apricot glow on white spindrift mist in the upper zone
  float mistBright = smoothstep(0.52, 0.88, lum) * upperMask;
  sunsetCol = mix(sunsetCol, c * vec3(1.04, 0.84, 0.78) + vec3(0.05, 0.02, 0.01), mistBright * 0.85);

  // Night: deep velvet midnight ocean, dreamy dark emerald-sapphire barrel, cool silver-blue foam!
  vec3 nightUpper  = c * vec3(0.22, 0.32, 0.52) + vec3(0.005, 0.012, 0.032);
  vec3 nightBarrel = c * vec3(0.18, 0.42, 0.54) + vec3(0.004, 0.025, 0.042);
  vec3 nightFoam   = c * vec3(0.46, 0.62, 0.78);
  vec3 nightCol    = mix(mix(nightUpper, nightBarrel, barrelMask), nightFoam, foamMask * 0.88);
  nightCol = mix(nightCol, c * vec3(0.42, 0.58, 0.76), mistBright * 0.80);

  return mix(mix(c, sunsetCol, uSunset * 0.90), nightCol, uNight * 0.92);
}

// Vertically-mirrored 3D Astronomical Moon Disc & Shimmering Glitter Track on the upper Prussian ocean (Night!)
void applyUpperSeaMoon(
  inout vec3 col,
  vec2 pCss,
  vec2 drift,
  float upperMask,
  float t,
  float night,
  float phase
) {
  if (night < 0.01 || uMoonPos.z < 4.0 || upperMask < 0.01) return;

  float mRad = uMoonPos.z;
  float wsX = sin(pCss.y * 0.24 - t * 1.9 + drift.y * 5.0) * 3.2 + drift.x * 4.5;
  float wsY = cos(pCss.x * 0.14 + t * 1.3 + drift.x * 3.5) * 1.5;
  vec2 mp = (pCss - uMoonPos.xy) + vec2(wsX, wsY);
  float dO = length(mp) - mRad;

  float moonTheta = phase * TAU;
  float illumFrac = 0.5 - 0.5 * cos(moonTheta);
  float phaseGlow = mix(0.24, 1.0, pow(max(0.0001, illumFrac), 0.62));

  // Shimmering horizontal moonlit ocean reflection column descending toward the wave crest!
  float dx = abs(pCss.x - uMoonPos.x + wsX * 1.4);
  float dy = pCss.y - uMoonPos.y;
  float colSpread = mRad * (0.72 + smoothstep(0.0, 260.0, max(0.0, dy)) * 1.35);
  float trackEnv = exp(-pow(dx / max(1.0, colSpread), 2.0))
                 * smoothstep(-mRad * 0.4, mRad * 0.8, dy)
                 * exp(-max(0.0, dy) / 280.0);
  float waveGlint = smoothstep(0.42, 0.82, 0.5 + 0.5 * sin(pCss.y * 0.34 - t * 2.4 + drift.x * 6.0));
  col += vec3(0.76, 0.92, 1.00) * trackEnv * (0.36 * waveGlint) * phaseGlow * night * upperMask;

  // Crisp reflected 3D Astronomical Moon Disc
  float disc = smoothstep(3.2, -2.0, dO);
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
    vec3 earthshine = col * 0.86 + mTex.rgb * vec3(0.055, 0.09, 0.135) + vec3(0.008, 0.020, 0.036);
    vec3 moonCol = mix(earthshine, moonLit, litPhase);

    float waveSlice = 0.76 + 0.24 * sin(pCss.y * 0.44 - t * 2.5 + drift.y * 5.0);
    col = mix(col, moonCol * (0.88 + 0.14 * waveSlice), disc * night * upperMask * mix(0.68, 0.84, waveSlice));
  }
}

void main() {
  vec2 viewCss  = uRes / max(0.5, uDpr);
  vec2 pCss     = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / max(0.5, uDpr);
  vec2 screenUv = pCss / max(vec2(1.0), viewCss);
  vec2 plateUv  = screenToPlateUv(screenUv, viewCss);

  float u = plateUv.x;
  float v = plateUv.y;

  // Keep UV animation displacement strictly zero at screen borders so CLAMP_TO_EDGE stays spotless!
  float edgeSafeX = smoothstep(0.0, 0.045, u) * smoothstep(1.0, 0.955, u);
  float edgeSafeY = smoothstep(0.0, 0.045, v) * smoothstep(1.0, 0.955, v);
  float edgeSafe  = edgeSafeX * edgeSafeY;

  // Structural masks anchored to our hand-painted jadewave-plate.webp
  float crestV = evalWaveCrestV(u);
  float foamV  = evalFoamLineV(u);

  float upperMask  = smoothstep(crestV + 0.035, crestV - 0.045, v);
  float foamMask   = smoothstep(foamV - 0.025, foamV + 0.045, v);
  float barrelMask = smoothstep(crestV - 0.015, crestV + 0.045, v)
                   * smoothstep(foamV + 0.025, foamV - 0.045, v)
                   * smoothstep(0.06, 0.22, u);

  // Smooth organic Studio Ghibli liquid motion fields
  vec2 nFlowA = texN(pCss + vec2(-uWaveTime * 16.0, uWaveTime * 4.5), 0.0018).rg - 0.5;
  vec2 nFlowB = texN(pCss * 1.4 + vec2(-uWaveTime * 9.5, -uWaveTime * 12.0), 0.0038).rg - 0.5;
  vec2 drift  = nFlowA * 1.15 + nFlowB * 0.60;

  // ---- 1. Living UV Wave Breathing & Dual-Phase Rising Glass-Wall Advection! ----
  // (A) Upper deep Prussian sea: serene horizontal ocean ripple undulation
  vec2 upperDisp = vec2(
    sin(v * 32.0 - uWaveTime * 1.15 + u * 5.0) * 0.0038 + nFlowA.x * 0.0045,
    cos(u * 14.0 - uWaveTime * 0.85 + v * 10.0) * 0.0022
  ) * upperMask;

  // (B) Concave Jade Barrel Wave: graceful organic breathing + UPWARD curved glass-sheet suction!
  float waveBreathY = (sin(u * 5.2 - uWaveTime * 0.82) * 0.0072 + cos(u * 9.4 - uWaveTime * 1.18) * 0.0034);
  float waveBreathX = sin(v * 11.0 - uWaveTime * 0.95) * 0.0042;
  vec2 barrelBreath = vec2(waveBreathX, waveBreathY) * barrelMask;

  // (C) Foreground Whitewater Foam Roller: gentle horizontal churning & rolling swell
  vec2 foamDisp = vec2(
    sin(v * 26.0 + uWaveTime * 1.65 + u * 8.0) * 0.0045 + nFlowB.x * 0.0050,
    cos(u * 18.0 - uWaveTime * 1.45) * 0.0032
  ) * foamMask;

  vec2 animUv = clamp(plateUv + (upperDisp + barrelBreath + foamDisp) * edgeSafe, 0.002, 0.998);

  // Dual-phase upward-rising flowmap advection inside the translucent emerald barrel!
  // Physically, water on the inside of a curling barrel wave streams UPWARD toward the curling lip!
  float fCycle = 2.8;
  float ph0 = fract(uWaveTime / fCycle);
  float ph1 = fract(ph0 + 0.5);
  float fBlend = abs(2.0 * ph0 - 1.0);

  // Curved upward-left flow tangent following the painted vertical brushstrokes of the barrel wall
  vec2 barrelFlowVec = vec2(-0.0065 * (1.0 - smoothstep(0.25, 0.75, u)), -0.022) * barrelMask * edgeSafe;
  vec3 plate0 = texture(uPlateTex, clamp(animUv - barrelFlowVec * (ph0 - 0.5), 0.002, 0.998)).rgb;
  vec3 plate1 = texture(uPlateTex, clamp(animUv - barrelFlowVec * (ph1 - 0.5), 0.002, 0.998)).rgb;
  vec3 plateCol = mix(plate0, plate1, fBlend);

  // ---- 2. Backlit Subsurface Jade Light Striations & Sunlit Glass Pulse Inside the Barrel ----
  // Rising luminous jade-mint striations following the curved barrel brushstrokes!
  float striaU = u * 18.0 + sin(v * 10.0 - uWaveTime * 0.7) * 0.65;
  float striaV = v * 9.0 + uWaveTime * 0.85;
  float lightRay = 0.5 + 0.5 * sin(striaU * 2.2 + texN(vec2(striaU * 0.14, striaV * 0.12), 1.0).r * 5.2);
  float sssCore  = smoothstep(0.22, 0.52, u) * smoothstep(0.95, 0.52, u)
                 * smoothstep(crestV + 0.02, crestV + 0.12, v)
                 * smoothstep(foamV - 0.03, crestV + 0.16, v);
  float sssPulse = (0.72 + 0.28 * sin(uWaveTime * 0.95 - u * 4.2)) * smoothstep(0.32, 0.88, lightRay);

  // Apply backlit emerald subsurface glow before mood grading so Day/Sunset/Night inherit natural harmony!
  vec3 sssTintDay = vec3(0.38, 0.92, 0.82);
  plateCol += sssTintDay * sssCore * sssPulse * 0.14 * (1.0 - uNight * 0.65);

  // Apply harmonious Studio Ghibli Day -> Sunset -> Night palette grading
  vec3 col = gradeOceanPlate(plateCol, barrelMask, foamMask, upperMask);

  // Extra golden backlit sun glow inside barrel at Sunset!
  if (uSunset > 0.01) {
    col += vec3(0.98, 0.68, 0.28) * sssCore * (0.14 + 0.12 * sssPulse) * uSunset;
  }

  // ---- 3. Matte Hand-Painted Anime Water Sparkles on the Upper Deep Blue Sea ----
  vec2 spP = vec2(pCss.x * 0.34 - uWaveTime * 11.0 + drift.x * 24.0, pCss.y * 1.95 + drift.y * 18.0);
  float spN = texN(spP, 0.012).r;
  float spTwinkle = 0.5 + 0.5 * sin(pCss.x * 0.028 - pCss.y * 0.04 + uWaveTime * 2.2 + spN * 6.28);
  float upperSpark = smoothstep(0.76, 0.85, spN * (0.72 + 0.36 * spTwinkle)) * upperMask * (1.0 - smoothstep(0.55, 0.82, dot(plateCol, vec3(0.33))));
  vec3 sparkCol = mix(mix(vec3(0.88, 0.96, 1.00), vec3(1.00, 0.88, 0.72), uSunset), vec3(0.84, 0.95, 1.00), uNight);
  col = mix(col, sparkCol, upperSpark * mix(0.52, 0.34, uNight));

  // Reflected 3D Astronomical Moon Disc on upper dark steel-blue sea (Night)
  applyUpperSeaMoon(col, pCss, drift, upperMask, uWaveTime, uNight, uMoonPhase);

  // ---- 4. Submerged Dolphins Swimming INSIDE the Glowing Translucent Jade Barrel (`uUnderTex`)! ----
  // Gently refract dolphins behind the curving glass water wall + glaze with live local translucent jade!
  vec2 underRefrUv = clamp(screenUv + (barrelBreath * 0.95 + nFlowB * 0.0028) * barrelMask, 0.001, 0.999);
  vec4 underDolph = texture(uUnderTex, underRefrUv);

  // Strict barrel-interior clip so swimming dolphins emerge organically from the dark left cave & stay inside the green glass!
  float caveInMask = smoothstep(0.11, 0.24, u) * smoothstep(crestV + 0.005, crestV + 0.055, v) * smoothstep(foamV + 0.012, foamV - 0.038, v);
  if (underDolph.a > 0.004 && caveInMask > 0.005) {
    vec3 dCol = clamp(underDolph.rgb / underDolph.a, 0.0, 1.0);
    // Depth-encoded opacity: softer/lower alpha = deeper inside the translucent jade wave wall!
    float subAlpha = underDolph.a * caveInMask;
    float depthVeil = mix(0.58, 0.14, smoothstep(0.35, 0.92, underDolph.a));

    // Grade dolphin silhouette smoothly to match Day / Sunset / Bioluminescent Night atmosphere
    dCol = mix(dCol, dCol * vec3(1.06, 0.82, 0.88), uSunset * 0.75);
    dCol = mix(dCol, dCol * vec3(0.45, 0.72, 0.95), uNight * 0.82);

    // Translucent glass-water glazing: blends local glowing emerald water right over the submerged dolphin body!
    vec3 submergedCol = mix(dCol, col * 1.04, depthVeil);
    // Preserve crisp luminous backlit aqua rim along the dorsal fin & back
    float rimGlow = smoothstep(0.42, 0.78, dCol.g) * smoothstep(0.45, 0.85, underDolph.a);
    vec3 rimTint = mix(mix(vec3(0.62, 0.98, 0.94), vec3(1.00, 0.86, 0.62), uSunset), vec3(0.30, 0.96, 1.00), uNight);
    submergedCol += rimTint * rimGlow * 0.26;

    col = mix(col, submergedCol, subAlpha * 0.96);

    // Nighttime Bioluminescent Plankton Aura directly around swimming dolphins inside the wave!
    if (uNight > 0.01 && uBiolum > 0.01) {
      float bioAura = smoothstep(0.04, 0.65, subAlpha) * (1.0 - smoothstep(0.75, 0.98, subAlpha) * 0.45);
      col += vec3(0.14, 0.88, 1.00) * bioAura * uNight * uBiolum * 0.42;
    }
  }

  // ---- 5. Nighttime Bioluminescent Crest & Foam Glow (Electric Cyan Plankton along Curling Lip!) ----
  if (uNight > 0.01 && uBiolum > 0.01) {
    float crestLip = exp(-pow((v - (crestV + 0.012)) / 0.038, 2.0)) * smoothstep(0.05, 0.28, u);
    float foamLip  = exp(-pow((v - (foamV + 0.018)) / 0.048, 2.0));
    float bioShimmer = 0.68 + 0.32 * texN(pCss + vec2(-uWaveTime * 22.0, uWaveTime * 9.0), 0.008).r;
    float bioBand = (crestLip * 0.85 + foamLip * 0.72 + sssCore * sssPulse * 0.45) * bioShimmer;
    vec3 bioCol = mix(vec3(0.04, 0.56, 0.96), vec3(0.20, 0.96, 1.00), smoothstep(0.25, 0.85, bioBand));
    col += bioCol * bioBand * uNight * uBiolum * 0.58;
  }

  // Subtle animated wind-swept spindrift crest shimmer along the left breaking wave lip
  float crestMist = exp(-pow((v - (crestV - 0.025)) / 0.075, 2.0)) * smoothstep(0.54, 0.10, u);
  float mistWisp  = smoothstep(0.38, 0.82, texN(pCss + vec2(uWaveTime * 26.0, uWaveTime * 15.0), 0.0042).r);
  vec3 mistCol    = mix(mix(vec3(0.92, 0.98, 1.00), vec3(1.00, 0.88, 0.80), uSunset), vec3(0.45, 0.68, 0.86), uNight);
  col = mix(col, mistCol, crestMist * mistWisp * clamp(uSpray, 0.0, 1.4) * 0.22);

  // ---- 6. Foreground Windswept Spindrift Spray Plumes & Playful Breaching Dolphin (`uOverTex`)! ----
  vec4 overSample = texture(uOverTex, screenUv);
  if (overSample.a > 0.004) {
    vec3 oCol = clamp(overSample.rgb / overSample.a, 0.0, 1.0);
    // Grade windswept mist & leaping dolphin consistently with Day / Sunset / Night
    oCol = mix(oCol, oCol * vec3(1.04, 0.86, 0.80) + vec3(0.03, 0.01, 0.01) * smoothstep(0.5, 0.9, oCol.r), uSunset * 0.84);
    oCol = mix(oCol, oCol * vec3(0.46, 0.66, 0.86), uNight * 0.82);
    col = mix(col, oCol, overSample.a);
    // Subtle bioluminescent sparkle in leaping splash droplets at Night!
    if (uNight > 0.01 && uBiolum > 0.01) {
      float sprayBright = smoothstep(0.55, 0.92, dot(overSample.rgb / overSample.a, vec3(0.33)));
      col += vec3(0.18, 0.92, 1.00) * sprayBright * overSample.a * uNight * uBiolum * 0.36;
    }
  }

  // ---- 7. Adaptive Desktop Icon Contrast Shield (Crisp White Icon Text Everywhere, Zero Ugly Holes!) ----
  if (uAdaptive >= 0.5) {
    float iconSdf = sampleField(pCss);
    float iconCover = smoothstep(26.0, -34.0, iconSdf);
    if (iconCover > 0.004) {
      float lumNow = dot(col, vec3(0.299, 0.587, 0.114));
      // Only gently calm overly bright white mist/foam areas directly behind desktop icons!
      float brightGlare = smoothstep(0.44, 0.86, lumNow);
      vec3 calmOceanTint = mix(mix(vec3(0.10, 0.32, 0.48), vec3(0.18, 0.22, 0.40), uSunset), vec3(0.03, 0.09, 0.19), uNight);
      col = mix(col, mix(col * 0.62, calmOceanTint, 0.45), iconCover * (0.14 + 0.54 * brightGlare));
    }
  }

  // Signature Scream cold-press watercolor paper tooth finish
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nGrain = texN(pCss + vec2(19.7, 53.1), 0.068);
  float paperTooth = (nPaper.b - 0.5) * 0.65 + (nGrain.b - 0.5) * 0.35;
  col *= 1.0 + paperTooth * 0.020;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
