/**
 * Four-Season Ghibli Tree Living Atmosphere Engine — Falling Petals, Leaves, Fireflies & Snow
 * Renders onto a crisp 2D Canvas GPU texture (`actorsTexture`):
 *   - ZERO boats / ZERO kayaks!
 *   - Detaches seasonal particles organically from the arching branches of the right-side ancient tree
 *     and carries them gracefully leftward across the open mirror lake on gentle alpine gusts:
 *       1. Spring (0): Hand-painted notched sakura cherry petals in blush pink, rose & warm ivory,
 *          tumbling with 3D foreshortening; petals touching the lake spawn concentric ripple rings
 *          and float gently along the mirror surface!
 *       2. Summer (1): Sunlit green leaves & warm floating pollen motes in Day/Sunset, transforming
 *          into softly pulsing Studio Ghibli fireflies dancing near the boughs & mirror lake at Night!
 *       3. Autumn (2): Rich 5-point Japanese maple & pointed oak leaves in vermilion, crimson,
 *          burnt-orange & honey-gold fluttering off the crown and landing with gentle water ripples!
 *       4. Winter (3): Soft multi-depth snowflakes drifting silently across the sky & shaking softly
 *          off the snow-dusted ancient limbs!
 *   - Smoothly controlled by `seasonWeights` (Spring/Summer/Autumn/Winter), `foliageFall` (0..1.5),
 *     `flow` (0..2.0), and time-of-day (`sunset`, `night`).
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp  = (a, b, t) => a + (b - a) * t;
const rand  = (a, b) => a + Math.random() * (b - a);

const HORIZON_Y = 0.685;

// Authentic Kazuo Oga seasonal particle color palettes
const SPRING_PALETTE = ['#FCE0E9', '#F8BDD0', '#F3A1BE', '#FFEBF0', '#E88EAC'];
const SUMMER_LEAF_PALETTE = ['#7DB456', '#5F9A44', '#A4C860', '#488240'];
const AUTUMN_PALETTE = ['#D8482A', '#E67A2E', '#F0B23A', '#B82E24', '#C95A28', '#E09630'];

function createDynamicTexture(gl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  return tex;
}

export function createAlpineLakeActorsController(gl) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d', { alpha: true });
  const actorsTexture = createDynamicTexture(gl);

  let viewW = 1280;
  let viewH = 720;
  let scale = 0.75;
  let lastSimT = 0;

  // Pool of airborne seasonal particles (petals / leaves / snowflakes)
  const MAX_AIR = 135;
  const air = [];

  // Pool of gentle lake-surface floating petals/leaves & expanding concentric ripple rings
  const ripples = [];
  const floaters = [];

  // Pool of warm nighttime Ghibli fireflies (Summer & warm Spring evenings!)
  const MAX_FIREFLIES = 28;
  const fireflies = [];

  function getTreeSpanNorm() {
    const aspect = viewW / Math.max(1, viewH);
    const w = Math.min(0.82, 1.02 / Math.max(0.85, aspect));
    return { left: 1.0 - w, width: w };
  }

  function pickDominantSeason(sw) {
    // Weighted random draw so during transitions both outgoing and incoming seasonal particles mix organically!
    const r = Math.random();
    if (r < sw[0]) return 0;
    if (r < sw[0] + sw[1]) return 1;
    if (r < sw[0] + sw[1] + sw[2]) return 2;
    return 3;
  }

  function spawnAirParticle(p, sw, scatterInitial = false) {
    const kind = pickDominantSeason(sw);
    const span = getTreeSpanNorm();
    p.kind = kind;
    p.phase = rand(0, Math.PI * 2);
    p.spinSpeed = rand(1.2, 3.2) * (Math.random() < 0.5 ? 1 : -1);
    p.rot = rand(0, Math.PI * 2);
    p.swayFreq = rand(0.9, 2.2);
    p.swayAmp = rand(0.012, 0.032);
    p.age = 0;

    if (kind === 3) {
      // Winter snow: drifts across the entire alpine sky + extra flakes shaking softly from the snowy tree boughs!
      const fromTree = Math.random() < 0.35;
      p.u = scatterInitial ? rand(-0.04, 1.04) : (fromTree ? span.left + rand(0.10, 0.96) * span.width : rand(-0.02, 1.08));
      p.v = scatterInitial ? rand(-0.04, 0.96) : (fromTree ? rand(0.10, 0.58) : rand(-0.08, -0.01));
      p.vx = rand(-0.028, -0.008);
      p.vy = rand(0.040, 0.088);
      p.size = rand(1.8, 4.8);
      p.color = Math.random() < 0.7 ? '#FFFFFF' : '#E3F0FC';
      p.alpha = rand(0.52, 0.92);
      p.life = rand(11, 20);
      p.canLand = Math.random() < 0.16;
    } else if (kind === 0) {
      // Spring Sakura: detaches right out of the pink cherry blossom canopy and flutters leftward over the lake!
      if (scatterInitial) {
        p.u = rand(0.08, 0.98);
        p.v = rand(0.10, 0.88);
      } else {
        p.u = span.left + rand(0.08, 0.96) * span.width;
        p.v = rand(0.08, 0.62);
      }
      p.vx = rand(-0.068, -0.024);
      p.vy = rand(0.026, 0.062);
      p.size = rand(3.6, 7.2);
      p.color = SPRING_PALETTE[(Math.random() * SPRING_PALETTE.length) | 0];
      p.alpha = rand(0.76, 0.98);
      p.life = rand(8, 16);
      p.canLand = Math.random() < 0.34;
    } else if (kind === 2) {
      // Autumn Maple: rich crimson & golden leaves spiraling off the tree boughs onto the lake!
      if (scatterInitial) {
        p.u = rand(0.06, 0.98);
        p.v = rand(0.10, 0.88);
      } else {
        p.u = span.left + rand(0.06, 0.96) * span.width;
        p.v = rand(0.08, 0.64);
      }
      p.vx = rand(-0.062, -0.020);
      p.vy = rand(0.032, 0.072);
      p.size = rand(4.8, 9.2);
      p.color = AUTUMN_PALETTE[(Math.random() * AUTUMN_PALETTE.length) | 0];
      p.alpha = rand(0.82, 0.98);
      p.life = rand(8, 15);
      p.shape = Math.random() < 0.65 ? 0 : 1; // 0 = 5-point maple, 1 = oak/oval leaf
      p.canLand = Math.random() < 0.36;
    } else {
      // Summer: ~45% breezy green leaves + ~55% soft sunlit golden dandelion/pollen motes!
      const isMote = Math.random() < 0.55;
      p.isMote = isMote;
      if (scatterInitial) {
        p.u = rand(0.08, 0.98);
        p.v = rand(0.10, 0.84);
      } else {
        p.u = span.left + rand(0.06, 0.94) * span.width;
        p.v = rand(0.10, 0.64);
      }
      p.vx = isMote ? rand(-0.032, -0.010) : rand(-0.056, -0.020);
      p.vy = isMote ? rand(-0.008, 0.016) : rand(0.028, 0.058);
      p.size = isMote ? rand(1.6, 3.4) : rand(4.0, 7.2);
      p.color = isMote ? '#FFF9DA' : SUMMER_LEAF_PALETTE[(Math.random() * SUMMER_LEAF_PALETTE.length) | 0];
      p.alpha = isMote ? rand(0.45, 0.80) : rand(0.76, 0.96);
      p.life = rand(8, 16);
      p.canLand = !isMote && Math.random() < 0.30;
    }
    p.landV = rand(HORIZON_Y + 0.04, 0.93);
  }

  function initFireflies() {
    fireflies.length = 0;
    const span = getTreeSpanNorm();
    for (let i = 0; i < MAX_FIREFLIES; i++) {
      fireflies.push({
        u: span.left - 0.14 + Math.random() * (span.width + 0.12),
        v: rand(0.28, 0.86),
        vx: rand(-0.014, 0.010),
        vy: rand(-0.009, 0.009),
        phase: rand(0, Math.PI * 2),
        pulseFreq: rand(1.2, 2.5),
        size: rand(2.2, 4.2)
      });
    }
  }

  // Initialize particle pool cleanly at Spring default
  for (let i = 0; i < MAX_AIR; i++) {
    const p = {};
    spawnAirParticle(p, [1, 0, 0, 0], true);
    air.push(p);
  }
  initFireflies();

  function resize(W, H, dpr = 1) {
    viewW = Math.max(1, W);
    viewH = Math.max(1, H);
    const targetW = Math.min(1600, Math.max(768, Math.round(viewW * Math.min(dpr, 1.25))));
    const targetH = Math.max(432, Math.round(targetW * (viewH / viewW)));
    scale = targetW / viewW;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
  }

  // Hand-painted notched Studio Ghibli Sakura Petal silhouette
  function drawSakuraPetal(x, y, sz, rot, tumble, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1.0, 0.28 + 0.72 * Math.abs(Math.cos(tumble)));
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -sz * 0.95);
    ctx.bezierCurveTo(sz * 0.85, -sz * 0.65, sz * 0.92, sz * 0.35, 0, sz * 0.92);
    ctx.bezierCurveTo(-sz * 0.92, sz * 0.35, -sz * 0.85, -sz * 0.65, 0, -sz * 0.95);
    ctx.closePath();
    ctx.fill();
    // Subtle sunlit ivory inner highlight
    ctx.fillStyle = 'rgba(255, 250, 252, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-sz * 0.16, -sz * 0.15, sz * 0.28, sz * 0.45, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Hand-painted 5-point Japanese Maple (Momiji) or pointed leaf silhouette
  function drawLeaf(x, y, sz, rot, tumble, color, alpha, isMaple) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1.0, 0.26 + 0.74 * Math.abs(Math.cos(tumble)));
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (isMaple) {
      // Classic graceful 5-lobe Japanese maple star silhouette
      const pts = [
        [0, -1.05], [0.22, -0.45], [0.88, -0.52], [0.42, -0.05],
        [0.72, 0.55], [0.16, 0.36], [0, 0.82], [-0.16, 0.36],
        [-0.72, 0.55], [-0.42, -0.05], [-0.88, -0.52], [-0.22, -0.45]
      ];
      ctx.moveTo(pts[0][0] * sz, pts[0][1] * sz);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * sz, pts[i][1] * sz);
      ctx.closePath();
    } else {
      // Pointed camphor / oak leaf
      ctx.moveTo(0, -sz);
      ctx.quadraticCurveTo(sz * 0.72, -sz * 0.15, 0, sz);
      ctx.quadraticCurveTo(-sz * 0.72, -sz * 0.15, 0, -sz);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }

  function updateAndRender(simT, flowT, opts = {}) {
    const sw = opts.seasonWeights || [1, 0, 0, 0]; // [spring, summer, autumn, winter]
    const foliageFall = clamp(opts.foliageFall ?? 0.85, 0, 1.6);
    const flow = Math.max(0, opts.flow ?? 1.0);
    const sunset = clamp(opts.sunset ?? 0, 0, 1);
    const night = clamp(opts.night ?? 0, 0, 1);

    const dt = clamp(simT - lastSimT, 0, 0.06);
    lastSimT = simT;
    const fDt = dt * flow;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const cw = canvas.width;
    const ch = canvas.height;
    const span = getTreeSpanNorm();

    // Active count scales smoothly with user's `foliageFall` slider (0 -> 0 particles, 0.85 -> rich poetic drift, 1.5 -> full storm!)
    // Winter snow uses higher count; Summer day uses sparser breezy leaves & sunlit motes!
    const seasonDensity = sw[0] * 0.78 + sw[1] * 0.38 + sw[2] * 0.72 + sw[3] * 1.00;
    const activeCount = foliageFall <= 0.01 ? 0 : Math.min(MAX_AIR, Math.round(MAX_AIR * clamp(foliageFall * 0.82 * seasonDensity, 0, 1)));

    // Gentle organic wind gust pulsing across the lake
    const gust = 1.0 + 0.32 * Math.sin(flowT * 0.42) + 0.16 * Math.sin(flowT * 1.15);

    // ---- 1. Update & Draw Lake-Surface Touchdown Ripple Rings + Floating Petals/Leaves ----
    const ringRgb = night > 0.5 ? '170, 214, 246' : (sunset > 0.4 ? '255, 212, 174' : '242, 250, 255');
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.age += fDt;
      if (r.age >= r.life) {
        ripples.splice(i, 1);
        continue;
      }
      const p = r.age / r.life;
      const lf = 1.0 - p;
      const rx = (3.0 + p * r.maxR) * scale;
      const ry = rx * 0.22; // Perspective-flat mirror lake ellipse!
      ctx.strokeStyle = `rgba(${ringRgb}, ${(lf * lf * 0.48).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.75, 1.25 * scale * lf);
      ctx.beginPath();
      ctx.ellipse(r.u * cw, r.v * ch, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let i = floaters.length - 1; i >= 0; i--) {
      const fl = floaters[i];
      fl.age += fDt;
      fl.u += fl.vx * fDt;
      fl.v += Math.sin(flowT * 1.4 + fl.phase) * 0.0012 * fDt;
      if (fl.age >= fl.life || fl.u < -0.02) {
        floaters.splice(i, 1);
        continue;
      }
      const fade = Math.min(1, fl.age * 3.0) * clamp(1.0 - (fl.age / fl.life), 0, 1);
      const fx = fl.u * cw;
      const fy = fl.v * ch;
      const sz = fl.size * scale;
      // Soft faint reflection directly beneath floating petal/leaf
      ctx.save();
      ctx.globalAlpha = fade * 0.28;
      ctx.fillStyle = fl.color;
      ctx.beginPath();
      ctx.ellipse(fx, fy + 2.2 * scale, sz * 0.9, sz * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Floating foreshortened petal/leaf sitting flat on water
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(1.0, 0.34);
      ctx.rotate(fl.rot);
      ctx.globalAlpha = fade * 0.88;
      ctx.fillStyle = fl.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz, sz * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---- 2. Update & Draw Airborne Seasonal Petals / Leaves / Snowflakes ----
    for (let i = 0; i < activeCount; i++) {
      const p = air[i];
      p.age += fDt;

      // Gently retire mismatched particles faster during a season switch so transitions feel snappy & magical!
      const kindWeight = sw[p.kind] ?? 0;
      const seasonalFade = clamp(kindWeight * 1.45, 0, 1);
      if (kindWeight < 0.04 && p.age > 0.6) {
        spawnAirParticle(p, sw, false);
        continue;
      }

      const swayX = Math.sin(flowT * p.swayFreq + p.phase) * p.swayAmp;
      const flutterY = Math.cos(flowT * (p.swayFreq * 1.35) + p.phase) * (p.swayAmp * 0.45);
      p.u += (p.vx * gust + swayX * 0.55) * fDt;
      p.v += (p.vy + flutterY * 0.45) * fDt;
      p.rot += p.spinSpeed * fDt;

      // Check gentle lake-surface landing (only over open water left of the foreground rocky bank!)
      const overOpenWater = p.u < (span.left + span.width * 0.38) && p.v >= p.landV && p.v > HORIZON_Y + 0.025;
      if (p.canLand && overOpenWater && fDt > 0.0005) {
        if (ripples.length < 28) {
          ripples.push({ u: p.u, v: p.v, age: 0, life: 2.6, maxR: p.kind === 3 ? 11 : 22 });
          if (p.kind !== 3) {
            // Subtle secondary outer echo ring for sakura & autumn leaves!
            ripples.push({ u: p.u, v: p.v, age: -0.32, life: 2.9, maxR: 28 });
          }
        }
        if (p.kind !== 3 && floaters.length < 18) {
          floaters.push({
            u: p.u, v: p.v, vx: rand(-0.010, -0.004),
            phase: rand(0, 6.28), rot: rand(0, 6.28),
            size: p.size * 0.85, color: p.color, age: 0, life: rand(5.5, 9.5)
          });
        }
        spawnAirParticle(p, sw, false);
        continue;
      }

      if (p.age >= p.life || p.u < -0.06 || p.v > 1.05 || p.v < -0.14) {
        spawnAirParticle(p, sw, false);
        continue;
      }

      const fadeIn = Math.min(1, p.age * 1.8);
      const fadeOut = clamp((p.life - p.age) * 1.1, 0, 1);
      const alpha = p.alpha * fadeIn * fadeOut * seasonalFade;
      if (alpha <= 0.01) continue;

      const px = p.u * cw;
      const py = p.v * ch;
      const sz = p.size * scale;
      const tumble = flowT * (1.8 + p.swayFreq) + p.phase;

      if (p.kind === 0) {
        drawSakuraPetal(px, py, sz, p.rot, tumble, p.color, alpha);
      } else if (p.kind === 2) {
        drawLeaf(px, py, sz, p.rot, tumble, p.color, alpha, p.shape === 0);
      } else if (p.kind === 3) {
        // Soft painterly snowflake puff
        const g = ctx.createRadialGradient(px, py, 0, px, py, sz * 1.15);
        g.addColorStop(0.0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(235, 246, 255, ${(alpha * 0.62).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(220, 240, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, sz * 1.15, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.isMote) {
        // Warm sunlit summer pollen/dandelion mote (fades out at Night as fireflies take over!)
        const dayVis = alpha * (1.0 - night * 0.85);
        if (dayVis > 0.01) {
          const g = ctx.createRadialGradient(px, py, 0, px, py, sz * 1.6);
          g.addColorStop(0.0, `rgba(255, 252, 224, ${dayVis.toFixed(3)})`);
          g.addColorStop(1.0, 'rgba(255, 248, 198, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, sz * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        drawLeaf(px, py, sz, p.rot, tumble, p.color, alpha, false);
      }
    }

    // ---- 3. Magical Studio Ghibli Night Fireflies (Summer & Warm Spring Nights!) ----
    const fireflyVis = clamp((sw[1] * 1.0 + sw[0] * 0.45) * smoothstep(0.18, 0.72, night) * clamp(foliageFall, 0, 1.35), 0, 1.2);
    if (fireflyVis > 0.01) {
      const fCount = Math.min(MAX_FIREFLIES, Math.round(MAX_FIREFLIES * Math.min(1, fireflyVis)));
      for (let i = 0; i < fCount; i++) {
        const f = fireflies[i];
        f.u += (f.vx + Math.sin(flowT * 0.7 + f.phase) * 0.012) * fDt;
        f.v += (f.vy + Math.cos(flowT * 0.9 + f.phase * 1.3) * 0.008) * fDt;
        // Gently wrap inside the lakeside tree & open shore habitat
        if (f.u < 0.18) f.u = 0.96;
        if (f.u > 0.98) f.u = 0.22;
        if (f.v < 0.22) f.vy = Math.abs(f.vy);
        if (f.v > 0.88) f.vy = -Math.abs(f.vy);

        const pulse = Math.pow(0.5 + 0.5 * Math.sin(simT * f.pulseFreq + f.phase), 2.2);
        const a = (0.18 + 0.82 * pulse) * Math.min(1, fireflyVis);
        const fx = f.u * cw;
        const fy = f.v * ch;
        const r = f.size * scale * (1.8 + 1.4 * pulse);

        const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, r);
        g.addColorStop(0.0, `rgba(255, 255, 200, ${(0.95 * a).toFixed(3)})`);
        g.addColorStop(0.32, `rgba(215, 252, 118, ${(0.58 * a).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(180, 240, 82, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.bindTexture(gl.TEXTURE_2D, actorsTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  return {
    actorsTexture,
    resize,
    updateAndRender
  };
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
