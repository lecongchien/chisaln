/**
 * Summer Surf Cove WebGL2 Shader — Authentic Studio Ghibli / Ponyo & Porco Rosso Anime Edition
 * Pure matte hand-painted anime gouache & cel-animation aesthetics matching Scream's signature style:
 *   1. Vibrant 4-tier Studio Ghibli stepped ocean palette (Deep Cobalt -> Vivid Cerulean ->
 *      Luminous Summer Turquoise -> Crystal Mint Shallows) blended with real hand-painted
 *      watercolor brushstrokes (`uSeaTex`) & warm creamy butter-gold gouache sand (`uSandTex`).
 *   2. Graceful, lyrical 3-wave anime shoreline choreography with RAZOR-CRISP cel-shaded white
 *      gouache foam ribbons (`smoothstep` hard anime paint edges, zero fuzzy CGI noise!),
 *      2-tone pastel-aqua cel undersides, and clean rounded hand-drawn foam-lace cutouts.
 *   3. Soft translucent floating foam shadows cast onto the sunlit sandy seabed beneath the
 *      crystal-clear mint shallows — classic Ghibli depth without noisy 3D physics jitter.
 *   4. Clean cel-shaded anime sunlit caustic ribbons gently drifting over the golden floor +
 *      crisp hand-painted elongated gouache water-sparkles (Shinkai / Kazuo Oga style).
 *   5. Smooth hand-painted honey-amber wet-sand crescent + crisp swash-washed seashells, pebbles
 *      & serene emerald sea turtle + Day / Shinkai Coral Sunset / Moonlit Bioluminescent Night!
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
const vec2 SWELL_DIR = vec2( 0.38,  0.925);
const vec2 SWELL_PRP = vec2(-0.925, 0.38);
const float PI       = 3.14159265;
const float TAU      = 6.28318530;

// ---- Studio Ghibli Summer Day Palette (Ponyo / Porco Rosso luminous matte gouache!) ----
const vec3 D_SEA_DEEP   = vec3(0.068, 0.355, 0.705); // Serene Ghibli azure-cobalt (icon pools)
const vec3 D_SEA_CERUL  = vec3(0.115, 0.605, 0.865); // Vivid summer anime cerulean
const vec3 D_SEA_TURQ   = vec3(0.265, 0.835, 0.845); // Luminous Okinawa turquoise
const vec3 D_SEA_MINT   = vec3(0.625, 0.945, 0.895); // Crystal glass mint shallows
const vec3 D_SAND_DRY   = vec3(0.982, 0.935, 0.812); // Clean creamy butter-gold anime sand
const vec3 D_SAND_WET   = vec3(0.835, 0.715, 0.525); // Warm honey-caramel wet sand
const vec3 D_FOAM_HI    = vec3(0.998, 0.996, 0.980); // Pure gouache cream-white foam
const vec3 D_FOAM_SH    = vec3(0.565, 0.895, 0.925); // Crisp pastel-aqua cel shadow rim
const vec3 D_CAUSTIC    = vec3(0.925, 1.000, 0.955); // Luminous pale mint-cream caustic ribbon
const vec3 D_SPARKLE    = vec3(1.000, 0.995, 0.960); // Matte painted gouache sparkle

// ---- Makoto Shinkai / Ghibli Coral Golden Sunset Palette ----
const vec3 S_SEA_DEEP   = vec3(0.145, 0.215, 0.485); // Twilight indigo-cobalt
const vec3 S_SEA_CERUL  = vec3(0.365, 0.435, 0.685); // Periwinkle dusk sea
const vec3 S_SEA_TURQ   = vec3(0.755, 0.595, 0.685); // Rose-lavender shallows
const vec3 S_SEA_MINT   = vec3(0.965, 0.765, 0.705); // Warm peach-coral shore glass
const vec3 S_SAND_DRY   = vec3(0.975, 0.835, 0.695); // Golden apricot dusk sand
const vec3 S_SAND_WET   = vec3(0.745, 0.565, 0.485); // Warm rose-amber wet sand
const vec3 S_FOAM_HI    = vec3(1.000, 0.932, 0.855); // Sun-kissed peach-cream foam
const vec3 S_FOAM_SH    = vec3(0.765, 0.605, 0.715); // Soft lilac-rose cel shadow rim
const vec3 S_CAUSTIC    = vec3(1.000, 0.895, 0.745); // Warm sunset gold caustic ribbon
const vec3 S_SPARKLE    = vec3(1.000, 0.935, 0.785); // Golden sunset anime glints

// ---- Studio Ghibli Starlit Moon Cove Night Palette ----
const vec3 N_SEA_DEEP   = vec3(0.024, 0.068, 0.195); // Velvet midnight indigo
const vec3 N_SEA_CERUL  = vec3(0.048, 0.168, 0.345); // Moonlit sapphire
const vec3 N_SEA_TURQ   = vec3(0.095, 0.315, 0.455); // Starlit cyan-teal
const vec3 N_SEA_MINT   = vec3(0.185, 0.475, 0.585); // Silver-aqua moon shallows
const vec3 N_SAND_DRY   = vec3(0.415, 0.475, 0.575); // Cool moonlight silver sand
const vec3 N_SAND_WET   = vec3(0.245, 0.315, 0.425); // Deep blue-silver damp sand
const vec3 N_FOAM_HI    = vec3(0.845, 0.935, 0.992); // Moonlit silver-white foam
const vec3 N_FOAM_SH    = vec3(0.285, 0.555, 0.725); // Cool moon-blue cel shadow rim
const vec3 N_CAUSTIC    = vec3(0.465, 0.805, 0.965); // Soft moonlit caustic ribbon
const vec3 N_SPARKLE    = vec3(0.885, 0.965, 1.000); // Starry white water glints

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

// Graceful sweeping diagonal anime cove shoreline (matches surf-scene.js 1:1!)
float evalNaturalBaySdf(vec2 pCss, vec2 viewCss) {
  vec2 uv = pCss / max(vec2(1.0), viewCss);
  float coveCurve = sin(uv.x * 3.2 + 0.50) * 0.055 + cos(uv.x * 5.8 - 1.10) * 0.018;
  float shoreY = 0.84 - uv.x * 0.36 + coveCurve;
  return (uv.y - shoreY) * viewCss.y;
}

float evalShoreWarp(vec2 pCss) {
  vec4 n1 = texN(pCss + vec2(uSeed * 11.0, -uSeed * 5.0), 0.00105);
  vec4 n2 = texN(pCss + vec2(-uSeed * 7.0, uSeed * 13.0), 0.0029);
  float amp = 1.0 + uEdge * 0.018;
  return ((n1.r - 0.5) * 28.0 + (n2.g - 0.5) * 10.0) * amp;
}

// Smooth matte Studio Ghibli painted gouache sand (clean & warm, zero noisy gravel!)
vec3 sampleGhibliSand(vec2 pCss) {
  vec2 uv1 = pCss / 660.0;
  vec2 rP  = vec2(pCss.x * 0.866 - pCss.y * 0.500, pCss.x * 0.500 + pCss.y * 0.866);
  vec2 uv2 = (rP + vec2(211.0, -137.0)) / 980.0;
  vec3 s1  = texture(uSandTex, uv1).rgb;
  vec3 s2  = texture(uSandTex, uv2).rgb;
  float w  = smoothstep(0.25, 0.75, texN(pCss + vec2(uSeed * 7.0), 0.0012).r);
  return mix(s1, s2, w * 0.50 + 0.25);
}

// Hand-painted wet-on-wet watercolor ocean brushstrokes gently drifting shoreward
vec3 sampleGhibliSeaBrush(vec2 pCss, vec2 drift, float t) {
  vec2 p1 = pCss + drift * 18.0 + SWELL_DIR * (t * 8.0);
  vec3 w1 = texture(uSeaTex, p1 / 680.0).rgb;
  vec2 rP = vec2(pCss.x * 0.540 - pCss.y * 0.841, pCss.x * 0.841 + pCss.y * 0.540);
  vec2 p2 = rP - drift * 14.0 + vec2(-t * 4.5, t * 6.0);
  vec3 w2 = texture(uSeaTex, (p2 + vec2(173.0, -219.0)) / 940.0).rgb;
  return mix(w1, w2, 0.48);
}

// Smooth low-frequency organic fluid watercolor flow (zero jagged jitter!)
vec2 evalAnimeDrift(vec2 pCss, float t) {
  vec2 f1 = texN(pCss + SWELL_DIR * (t * 9.5), 0.0016).rg - 0.5;
  vec2 f2 = texN(pCss * 1.35 - SWELL_PRP * (t * 6.2) + f1 * 42.0, 0.0034).rg - 0.5;
  return f1 * 1.15 + f2 * 0.65;
}

/**
 * Clean Cel-Shaded Studio Ghibli Sunlight Caustic Ribbons (Makoto Shinkai / Ponyo style!)
 * Wide, smooth, organically curving luminous light webs drifting softly over the shallow sand —
 * 100% time-invariant (zero Moire, zero static!), with crisp hand-painted anime edges!
 */
float evalGhibliCaustics(vec2 pCss, float t, float waterDepthPx) {
  // Smooth organic domain warp so caustic ribbons curve like liquid paint
  vec2 w;
  w.x = sin(pCss.y * 0.014 + pCss.x * 0.007 - t * 0.48) * 22.0;
  w.y = cos(pCss.x * 0.013 - pCss.y * 0.008 - t * 0.42) * 22.0;
  vec2 q = pCss + w;

  // Dual overlapping broad anime light ribbons (wavelength ~110-150 px)
  float a = sin(dot(q, vec2( 0.030,  0.044)) - t * 0.92);
  float b = sin(dot(q, vec2(-0.036,  0.040)) - t * 0.78 + 1.4);
  float c = sin(dot(q, vec2( 0.048, -0.024)) - t * 0.65 + 2.8);

  // Soft ridges along the zero-crossings / interference peaks -> rounded interlocking light net!
  float ridge1 = 1.0 - abs(a + b) * 0.55;
  float ridge2 = 1.0 - abs(b - c) * 0.58;
  float rawNet = max(ridge1, ridge2 * 0.88);

  // Crisp Ghibli painted cel-edge (smooth enough to look like watercolor, crisp enough to feel hand-drawn!)
  float celRibbon = smoothstep(0.74, 0.86, rawNet);
  float softGlow  = smoothstep(0.56, 0.82, rawNet) * 0.28;

  // Visible right across the crystal mint & shallow turquoise band (12..210 px)
  float env = smoothstep(10.0, 38.0, waterDepthPx) * (1.0 - smoothstep(155.0, 290.0, waterDepthPx) * 0.72);
  return (celRibbon + softGlow) * env;
}

/**
 * Hand-Painted Elongated Gouache Sun-Sparkles (Porco Rosso / Kazuo Oga style!)
 * Crisp, slender painted white light strokes twinkling serenely across sunlit water crests!
 */
float evalGhibliSparkles(vec2 pCss, vec2 drift, float t, float waterDepthPx) {
  // Align sparkle brush strokes parallel to wave crests (SWELL_PRP)
  float uCross = dot(pCss, SWELL_PRP);
  float uAlong = dot(pCss, SWELL_DIR);
  vec2 sp1 = vec2(uCross * 0.36 + drift.x * 26.0, uAlong * 1.45 - t * 14.0 + drift.y * 22.0);
  vec2 sp2 = vec2(uCross * 0.52 - drift.y * 20.0 + 91.0, uAlong * 1.85 - t * 19.0 - 47.0);

  float n1 = texN(sp1, 0.0115).r;
  float n2 = texN(sp2, 0.0155).g;
  float twinkle = 0.5 + 0.5 * sin(uCross * 0.032 - uAlong * 0.025 + t * 2.15 + n1 * 6.28);

  float dash1 = smoothstep(0.74, 0.83, n1 * (0.72 + 0.35 * twinkle));
  float dash2 = smoothstep(0.77, 0.85, n2 * (0.70 + 0.38 * (1.0 - twinkle)));

  float env = smoothstep(26.0, 88.0, waterDepthPx);
  return clamp(max(dash1, dash2 * 0.82), 0.0, 1.0) * env;
}

/**
 * Evaluates our 3-Wave Hand-Animated Studio Ghibli Shoreline Choreography!
 * Returns:
 *   x = maxSwashReach (signed CSS px reach of leading water sheet onto sand)
 *   y = foamMain      (crisp cel-shaded white gouache leading ribbons + rounded lace cutouts)
 *   z = foamCelRim    (crisp pastel-aqua anime shadow rim tucked behind/ahead of foam)
 *   w = wetSandMem    (clean honey-amber hand-painted wet-sand band left behind retreating waves)
 */
void evalGhibliWaves(
  vec2 pCss,
  float sShore,
  vec2 drift,
  float t,
  float waveAmp,
  out float maxSwashReach,
  out float foamMain,
  out float foamCelRim,
  out float foamShadowCast,
  out float wetSandMem,
  out float swellLift,
  out float biolumOut
) {
  // Smooth organic scalloped curvature along the beach so wave fronts arch gracefully (zero jitter!)
  float alongBeach = dot(pCss, SWELL_PRP);
  float waveCurve  = sin(alongBeach * 0.0085 + 0.6) * 0.085 + cos(alongBeach * 0.0165 - 1.2) * 0.040;
  float nSlow      = (texN(pCss + vec2(uSeed * 5.0), 0.0014).r - 0.5) * 0.12;
  float phaseOff   = waveCurve + nSlow;

  // Hand-drawn smooth scallop shape along the leading foam ribbon (rounded organic lobes ~70-120px wide!)
  float scallop = sin(alongBeach * 0.042 + drift.x * 2.2) * 7.5
                + cos(alongBeach * 0.082 - drift.y * 1.8) * 3.8
                + (texN(pCss + drift * 12.0, 0.0065).g - 0.5) * 9.0;

  // Smooth rounded cel-cutout bubble holes (stretched softly along wave crest, ZERO gritty noise!)
  vec2 laceP1 = vec2(alongBeach * 0.68, dot(pCss, SWELL_DIR) * 1.15 - t * 18.0) + drift * 22.0;
  vec2 laceP2 = vec2(alongBeach * 1.12 + 73.0, dot(pCss, SWELL_DIR) * 1.65 - t * 24.0) - drift * 16.0;
  float holeA = texN(laceP1, 0.0115).r; // ~60px rounded anime cutouts!
  float holeB = texN(laceP2, 0.0225).g; // ~30px secondary rounded anime cutouts!
  float laceField = 1.0 - (holeA * 0.62 + holeB * 0.38);

  maxSwashReach  = -18.0;
  foamMain       = 0.0;
  foamCelRim     = 0.0;
  foamShadowCast = 0.0;
  wetSandMem     = 0.0;
  swellLift      = 0.0;
  biolumOut      = 0.0;

  float ampScale = clamp(waveAmp, 0.0, 1.45);
  float period   = 11.4; // Serene, meditative Studio Ghibli rhythm (~3.8s between graceful waves!)

  for (int k = 0; k < 3; k++) {
    float age = fract(t / period + float(k) * (1.0 / 3.0) + phaseOff);

    // Smooth lyrical anime travel curve cS(age):
    //   0.00..0.56: glides smoothly from outer turquoise (-340px) toward shoreline (0px) with shoaling deceleration
    //   0.56..0.76: gracefully arcs up onto warm golden sand (+62px * ampScale) and pauses poetically at v = 0
    //   0.76..1.00: recedes smoothly back down into the crystal shallows (-16px)
    float runupMax = 58.0 * mix(0.35, 1.15, clamp(ampScale, 0.0, 1.2));
    float cS;
    if (age < 0.56) {
      float uApp = age / 0.56;
      cS = -350.0 * pow(1.0 - uApp, 1.52);
    } else if (age < 0.76) {
      float uRun = (age - 0.56) / 0.20;
      cS = runupMax * sin(uRun * PI * 0.5);
    } else {
      float uRet = (age - 0.76) / 0.24;
      cS = runupMax * cos(uRet * PI * 0.5) - 16.0 * smoothstep(0.60, 1.0, uRet);
    }

    // Exact locked scalloped crest position shared between water edge & white foam ribbon (zero detach!)
    float crestPos  = cS + scallop * mix(0.42, 0.78, smoothstep(-220.0, 0.0, cS));
    float swashGain = smoothstep(0.47, 0.56, age);
    float swashEdge = mix(-18.0, crestPos, swashGain);
    maxSwashReach = max(maxSwashReach, swashEdge);

    // Clean hand-painted honey-amber wet-sand crescent remembering peak reach & fading smoothly
    float wetRise = smoothstep(0.54, 0.76, age);
    float wetFade = 1.0 - smoothstep(0.76, 0.995, age);
    float wetBound = mix(-8.0, runupMax + 4.0, wetRise) + scallop * 0.74;
    // Crisp soft-feathered gouache wet-sand line (~5px watercolor feather!)
    float inWet = 1.0 - smoothstep(wetBound - 4.0, wetBound + 4.0, sShore);
    wetSandMem = max(wetSandMem, inWet * wetRise * (0.28 + 0.72 * wetFade));

    // Distance behind this wave's crisp scalloped leading crest
    float dBehind  = crestPos - sShore;

    // Gentle luminous turquoise swell band directly behind approaching wave front
    float swBand = smoothstep(-5.0, 12.0, dBehind) * (1.0 - smoothstep(16.0, 74.0, dBehind))
                 * smoothstep(0.04, 0.22, age) * (1.0 - smoothstep(0.68, 0.86, age));
    // Slender hand-painted outer ocean crest highlight stroke (-340..-130px) — iconic Ponyo/Porco Rosso touch!
    float outerBreakup = smoothstep(0.32, 0.62, texN(vec2(alongBeach * 0.0085 + float(k) * 0.37, cS * 0.004), 1.0).r);
    float outerStroke  = smoothstep(-1.5, 1.5, dBehind) * (1.0 - smoothstep(4.0, 7.5, dBehind))
                       * smoothstep(-345.0, -250.0, cS) * (1.0 - smoothstep(-155.0, -90.0, cS))
                       * outerBreakup * clamp(ampScale, 0.0, 1.1);
    swellLift = max(swellLift, max(swBand, outerStroke * 1.35));

    if (ampScale > 0.02) {
      // Visibility envelope: appears softly as slender white crest at -240px, peaks crisply at -90..+55px, fades gently on retreat
      float waveVis = smoothstep(-250.0, -95.0, cS) * (1.0 - smoothstep(0.79, 0.985, age));
      float strength = waveVis * clamp(ampScale * 1.08, 0.0, 1.15);

      if (strength > 0.01) {
        // 1. CRISP HAND-DRAWN WHITE GOUACHE LEADING RIBBON (hard 2px anime cel edge!)
        float lipWidth = mix(7.5, 13.5, smoothstep(-190.0, -25.0, cS))
                       * mix(1.0, 0.58, smoothstep(0.60, 0.88, age));
        lipWidth *= 0.84 + 0.32 * sin(alongBeach * 0.055 + float(k) * 2.1);

        float leadingRibbon = smoothstep(-1.2, 1.4, dBehind)
                            * (1.0 - smoothstep(lipWidth - 1.6, lipWidth + 1.6, dBehind));

        // 2. CLASSIC GHIBLI CEL-CUTOUT FOAM LACE (rounded transparent turquoise holes behind the ribbon!)
        float wakeLen = mix(36.0, 84.0, smoothstep(-170.0, -10.0, cS))
                      * (1.0 - smoothstep(0.74, 0.96, age) * 0.55);
        float wakeU = clamp((dBehind - lipWidth * 0.65) / max(1.0, wakeLen), 0.0, 1.0);
        float inWake = smoothstep(lipWidth * 0.55 - 1.5, lipWidth * 0.55 + 2.0, dBehind)
                     * (1.0 - smoothstep(wakeLen - 8.0, wakeLen + 4.0, dBehind));

        // Threshold rises smoothly behind lip => big white patches w/ small oval holes -> thin interlocking strands -> tiny foam islands!
        float cutThresh = mix(0.32, 0.74, pow(wakeU, 0.85));
        // HARD ANIME CEL EDGE (narrow 0.07 transition = authentic hand-inked animation cel!)
        float celLace = smoothstep(cutThresh - 0.035, cutThresh + 0.035, laceField) * inWake;

        // Combine leading ribbon + cel cutout lace
        float waveFoam = max(leadingRibbon, celLace * 0.94) * smoothstep(0.08, 0.32, strength);
        foamMain = max(foamMain, waveFoam);

        // 3. CRISP 2-TONE PASTEL-AQUA CEL SHADOW RIM tucked 4px ahead/underneath the white foam ribbon!
        float rimBand = smoothstep(-5.5, -1.8, dBehind) * (1.0 - smoothstep(-0.5, 2.5, dBehind))
                      * smoothstep(0.14, 0.40, strength);
        foamCelRim = max(foamCelRim, rimBand);

        // 4. SOFT TRANSLUCENT FLOATING FOAM SHADOW projected 10px ahead onto sandy seabed in clear shallows!
        float shPos = dBehind + 9.0;
        float shLead = smoothstep(-2.0, 2.5, shPos) * (1.0 - smoothstep(lipWidth + 3.0, lipWidth + 11.0, shPos));
        foamShadowCast = max(foamShadowCast, shLead * strength * 0.75);

        // Nighttime anime bioluminescent crest energy
        biolumOut = max(biolumOut, max(leadingRibbon * 1.1, celLace * 0.75) * strength);
      }
    }
  }
}

// Vertically-mirrored 3D Astronomical Moon Reflection on open deeper lagoon water (Night)
void applySeaMoonReflection(
  inout vec3 seaCol,
  vec2 pCss,
  vec2 drift,
  float depthPx,
  float t,
  float night,
  float phase
) {
  if (night < 0.01 || uMoonPos.z < 4.0) return;
  float waterVis = smoothstep(32.0, 108.0, depthPx);
  if (waterVis < 0.004) return;

  float mRad = uMoonPos.z;
  float wsX = sin(pCss.y * 0.16 - t * 1.85 + drift.y * 4.5) * 2.8 + drift.x * 5.0;
  float wsY = cos(pCss.x * 0.13 + t * 1.45 + drift.x * 3.8) * 1.6 + drift.y * 3.0;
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
  float crestSpark = smoothstep(0.55, 0.85, 0.5 + 0.5 * sin(dot(pCss, incDir) * 0.26 - t * 2.1 + drift.x * 5.0));
  seaCol += vec3(0.86, 0.95, 1.00) * trackEnv * (0.34 * crestSpark) * phaseGlow * night * waterVis;

  float disc = smoothstep(3.4, -2.2, dO);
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

    float waveSlice = 0.78 + 0.22 * sin(pCss.y * 0.38 - t * 2.2 + drift.y * 4.5);
    float fresnelWater = mix(0.70, 0.86, waveSlice);
    seaCol = mix(seaCol, moonCol * (0.88 + 0.14 * waveSlice), disc * night * waterVis * fresnelWater);
  }
}

void main() {
  vec2 viewCss  = uRes / max(0.5, uDpr);
  vec2 pCss     = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / max(0.5, uDpr);
  vec2 screenUv = pCss / max(vec2(1.0), viewCss);

  // Mood-interpolated Studio Ghibli matte gouache palette (Day -> Shinkai Sunset -> Moonlit Night)
  vec3 seaDeep   = mix(mix(D_SEA_DEEP,  S_SEA_DEEP,  uSunset), N_SEA_DEEP,  uNight);
  vec3 seaCerul  = mix(mix(D_SEA_CERUL, S_SEA_CERUL, uSunset), N_SEA_CERUL, uNight);
  vec3 seaTurq   = mix(mix(D_SEA_TURQ,  S_SEA_TURQ,  uSunset), N_SEA_TURQ,  uNight);
  vec3 seaMint   = mix(mix(D_SEA_MINT,  S_SEA_MINT,  uSunset), N_SEA_MINT,  uNight);
  vec3 sandDry   = mix(mix(D_SAND_DRY,  S_SAND_DRY,  uSunset), N_SAND_DRY,  uNight);
  vec3 sandWet   = mix(mix(D_SAND_WET,  S_SAND_WET,  uSunset), N_SAND_WET,  uNight);
  vec3 foamHi    = mix(mix(D_FOAM_HI,   S_FOAM_HI,   uSunset), N_FOAM_HI,   uNight);
  vec3 foamSh    = mix(mix(D_FOAM_SH,   S_FOAM_SH,   uSunset), N_FOAM_SH,   uNight);
  vec3 caustCol  = mix(mix(D_CAUSTIC,   S_CAUSTIC,   uSunset), N_CAUSTIC,   uNight);
  vec3 sparkCol  = mix(mix(D_SPARKLE,   S_SPARKLE,   uSunset), N_SPARKLE,   uNight);

  vec4 nMacro = texN(pCss + vec2(uSeed * 17.0), 0.0012);
  vec4 nPaper = texN(pCss, 0.032);
  vec4 nGrain = texN(pCss + vec2(19.7, 53.1), 0.068);
  // Subtle Arches cold-press watercolor paper tooth (Scream signature matte finish!)
  float paperTooth = (nPaper.b - 0.5) * 0.65 + (nGrain.b - 0.5) * 0.35;

  // ---- 1. Unified Cove Shoreline SDF + Adaptive Desktop Icon Lagoon ----
  float baySdf = evalNaturalBaySdf(pCss, viewCss);
  float rawSdf = baySdf;
  float iconPoolBoost = 0.0;
  if (uAdaptive >= 0.5) {
    float iconSdf = sampleField(pCss);
    rawSdf = smin(iconSdf, baySdf, 48.0);
    // Serene deep azure lagoon directly under desktop icons so white icon labels stay ultra-crisp!
    iconPoolBoost = smoothstep(24.0, -52.0, iconSdf);
  }
  float sShore = rawSdf + evalShoreWarp(pCss);
  vec2  drift  = evalAnimeDrift(pCss, uWaveTime);

  // ---- 2. Lyrical 3-Wave Studio Ghibli Shoreline Choreography ----
  float maxSwashReach, foamMain, foamCelRim, foamShadowCast, wetSandMem, swellLift, biolumEnergy;
  evalGhibliWaves(
    pCss, sShore, drift, uWaveTime, uWaveAmp,
    maxSwashReach, foamMain, foamCelRim, foamShadowCast, wetSandMem, swellLift, biolumEnergy
  );

  float waterDepth = maxSwashReach - sShore;
  float posDepth   = max(0.0, waterDepth);
  // Crisp 2px hand-painted anime shoreline edge!
  float waterMask  = smoothstep(-1.0, 1.4, waterDepth);

  // ---- 3. Clean Warm Studio Ghibli Gouache Sand (Butter-Gold Dry + Honey-Amber Wet Band) ----
  // Gentle painterly wobble refraction of submerged sand & shells (zero noisy jitter!)
  vec2 animeRefr = drift * clamp(posDepth * 0.07, 0.0, 10.0) * waterMask;
  vec3 rawSand   = sampleGhibliSand(pCss + animeRefr);
  vec3 sandArt   = sandDry * clamp(rawSand / vec3(0.955, 0.915, 0.795), 0.86, 1.12);

  // Soft painterly warm dune tonal wash on dry upper beach
  float duneWash = (nMacro.r - 0.5) * 0.055 * smoothstep(20.0, 110.0, sShore);
  sandArt *= 1.0 + duneWash;

  // Clean smooth honey-caramel wet-sand band (warm & inviting, never muddy!)
  vec3 dampSand = mix(sandArt * 0.84, sandWet, 0.62);
  vec3 beachCol = mix(sandArt, dampSand, wetSandMem * 0.88);

  // Crisp subtle warm-ochre cel contact shadow right ahead of the advancing glassy water edge!
  float edgeShadow = smoothstep(-6.0, -0.5, waterDepth) * (1.0 - smoothstep(-0.2, 1.8, waterDepth));
  beachCol *= 1.0 - edgeShadow * mix(0.16, 0.10, uNight);

  // ---- 4. Stepped Studio Ghibli 4-Tier Watercolor Sea + Soft Seabed & Cel Caustic Ribbons ----
  float optDepth = posDepth + iconPoolBoost * 175.0;

  // Stepped painterly Ghibli depth tiers (organic soft-feathered cel bands instead of flat CGI linear fade!)
  float depthJit = (nMacro.g - 0.5) * 24.0 + drift.y * 16.0;
  float dBand    = optDepth + depthJit;

  float tMintToTurq  = smoothstep(26.0, 68.0, dBand);
  float tTurqToCerul = smoothstep(115.0, 190.0, dBand);
  float tCerulToDeep = smoothstep(245.0, 360.0, dBand);

  vec3 ghibliWater = mix(seaMint, seaTurq, tMintToTurq);
  ghibliWater = mix(ghibliWater, seaCerul, tTurqToCerul);
  ghibliWater = mix(ghibliWater, seaDeep, tCerulToDeep);

  // Subtle luminous mint lift along incoming rolling wave swells
  ghibliWater = mix(ghibliWater, mix(seaMint, seaTurq, 0.35), swellLift * 0.32 * (1.0 - tCerulToDeep * 0.65));

  // Blend in authentic hand-painted wet-on-wet watercolor brushstrokes (`uSeaTex`)!
  vec3 seaPaint = sampleGhibliSeaBrush(pCss, drift, uWaveTime);
  vec3 seaPaintGraded = mix(
    mix(seaPaint, seaPaint * vec3(1.12, 0.78, 0.88) + vec3(0.06, 0.02, 0.05), uSunset * 0.82),
    seaPaint * vec3(0.22, 0.38, 0.60) + vec3(0.008, 0.020, 0.062),
    uNight * 0.88
  );
  // Keep watercolor brush texture delicately visible across turquoise & cerulean bands
  float paintMix = mix(0.16, 0.30, tMintToTurq) * (1.0 - tCerulToDeep * 0.25);
  ghibliWater = mix(ghibliWater, seaPaintGraded, paintMix);

  // Crystal-clear shallow seabed reveal (0..130px shows warm sunlit sand, submerged shells & sea turtle!)
  vec3 seabedCol = dampSand;
  vec2 underUv = clamp(screenUv + animeRefr / max(vec2(1.0), viewCss), 0.001, 0.999);
  vec4 underSample = texture(uUnderTex, underUv);
  if (underSample.a > 0.004) {
    vec3 uCol = clamp(underSample.rgb / underSample.a, 0.0, 1.0);
    uCol = mix(uCol, uCol * vec3(1.03, 0.86, 0.80), uSunset * 0.72);
    uCol = mix(uCol, uCol * vec3(0.36, 0.52, 0.70), uNight * 0.84);
    seabedCol = mix(seabedCol, uCol, underSample.a * 0.94);
    beachCol  = mix(beachCol, uCol, underSample.a * (1.0 - waterMask) * 0.94);
  }

  // Soft translucent cyan shadow projected onto the golden seabed right under floating shallows foam!
  float shMask = foamShadowCast * smoothstep(6.0, 30.0, posDepth) * (1.0 - smoothstep(130.0, 220.0, posDepth));
  seabedCol = mix(seabedCol, seabedCol * mix(vec3(0.60, 0.84, 0.88), vec3(0.45, 0.58, 0.74), uNight), shMask * 0.52);

  // Clean cel-shaded Studio Ghibli sunlit caustic ribbons dancing smoothly on both shallow sand & turquoise water!
  float caust = evalGhibliCaustics(pCss, uWaveTime, posDepth) * (1.0 - iconPoolBoost * 0.45) * (1.0 - shMask * 0.7);
  seabedCol = mix(seabedCol, caustCol, caust * mix(0.36, 0.14, uNight));

  // Luminous Ghibli crystal-glass transition from clear golden shallows into vibrant turquoise-cobalt!
  float sandReveal = exp(-optDepth * 0.0155);
  vec3 seaCol = mix(ghibliWater, mix(seabedCol, seaMint, 0.24), sandReveal * 0.88);
  // Subtle anime sunlight ribbon sheen continuing cleanly across the mid-turquoise band!
  seaCol = mix(seaCol, mix(seaMint, caustCol, 0.60), caust * (1.0 - sandReveal * 0.65) * mix(0.24, 0.10, uNight));

  // Crisp hand-painted gouache sun-glint sparkles twinkling peacefully on sunlit anime water!
  float sparkles = evalGhibliSparkles(pCss, drift, uWaveTime, posDepth) * (1.0 - foamMain * 0.9);
  seaCol = mix(seaCol, sparkCol, sparkles * mix(0.68, 0.32, uNight) * (1.0 - iconPoolBoost * 0.35));

  // Reflected 3D Astronomical Moon Disc on deeper open cove water (Night)
  applySeaMoonReflection(seaCol, pCss, drift, optDepth, uWaveTime, uNight, uMoonPhase);

  // ---- 5. Hand-Painted Dry & Swash-Zone Seashells, Pebbles & Coral Starfish ----
  vec4 beachShell = texture(uSurfaceTex, screenUv);
  if (beachShell.a > 0.004) {
    vec3 shCol = clamp(beachShell.rgb / beachShell.a, 0.0, 1.0);
    float shellWet = clamp(max(wetSandMem, waterMask), 0.0, 1.0);
    shCol = mix(shCol, shCol * vec3(0.88, 0.86, 0.84), shellWet * 0.42);
    shCol = mix(shCol, shCol * vec3(1.03, 0.86, 0.80) + vec3(0.03, 0.01, 0.01) * (1.0 - shCol.b), uSunset * 0.82);
    shCol = mix(shCol, shCol * vec3(0.38, 0.50, 0.66), uNight * 0.86);
    beachCol = mix(beachCol, shCol, beachShell.a);
    // Shells covered by a clear mint swash sheet show cleanly underneath the translucent water!
    seaCol = mix(seaCol, mix(shCol, seaMint, 0.24), beachShell.a * smoothstep(38.0, 0.0, posDepth) * 0.88);
  }

  // ---- 6. Composite Crystal Sea over Warm Sand + 2-Tone Cel-Shaded Ghibli White Foam! ----
  vec3 col = mix(beachCol, seaCol, waterMask);

  // Crisp pastel-aqua cel underside rim tucked right along the foam edge (iconic Studio Ghibli anime touch!)
  if (foamCelRim > 0.005) {
    vec3 rimCol = mix(mix(sandWet * 0.92, foamSh, waterMask), foamSh, 0.72);
    col = mix(col, rimCol, foamCelRim * mix(0.76, 0.52, uNight));
  }

  // Pure hand-painted matte cream-white cel-shaded foam ribbons & clean rounded cutout lace!
  if (foamMain > 0.005) {
    // Subtle warm-cream top / cool-aqua tint blend gives authentic anime cel polish
    vec3 paintedFoam = mix(foamSh, foamHi, smoothstep(0.18, 0.65, foamMain));
    paintedFoam *= 1.0 + paperTooth * 0.024;
    col = mix(col, paintedFoam, smoothstep(0.12, 0.72, foamMain) * mix(0.97, 0.86, uNight));
  }

  // ---- 7. Nighttime Anime Bioluminescent Plankton Glow along Crisp Foam Ribbons ----
  if (uNight > 0.01 && uBiolum > 0.01 && biolumEnergy > 0.01) {
    float bioWave = 0.75 + 0.25 * sin(dot(pCss, SWELL_PRP) * 0.035 - uWaveTime * 2.4);
    vec3 bioCore = vec3(0.24, 0.96, 1.00);
    vec3 bioHalo = vec3(0.08, 0.58, 0.98);
    vec3 bioCol  = mix(bioHalo, bioCore, smoothstep(0.25, 0.85, biolumEnergy));
    col += bioCol * pow(biolumEnergy, 1.15) * bioWave * uNight * uBiolum * 0.72;
  }

  // Signature Scream cold-press watercolor paper tooth finish
  col *= 1.0 + paperTooth * 0.022;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
