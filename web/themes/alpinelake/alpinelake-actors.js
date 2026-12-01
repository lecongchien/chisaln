/**
 * Four-Season Ghibli Tree Living Wind-Physics & Atmosphere Engine
 * Renders onto a crisp 2D Canvas GPU texture (`actorsTexture`):
 *   1. 36 ARTICULATED HAND-PAINTED KAZUO OGA FOLIAGE SPRIGS (Spring Sakura / Summer Emerald /
 *      Autumn Maple) pinned around the tree's outer canopy rim & interior leaf gaps ('ke la'),
 *      each simulated at 60fps with a TRUE 2ND-ORDER HOOKE'S LAW SPRING-DAMPER PENDULUM
 *      (`theta'' = tau_wind(u, v, t) - k*theta - c*theta'`) synchronized with the shader's
 *      traveling wind-gust wave & elastic cantilever branch bend!
 *   2. GUST-COUPLED LEAF & PETAL SHEDDING: whenever a traveling breeze wave peaks and whips
 *      an outer sprig, sakura petals / sunlit leaves / crimson autumn maple leaves / snow puffs
 *      physically detach right from that moving sprig tip and sail leftward across the mirror lake!
 *   3. LAKE TOUCHDOWN RIPPLES & FLOATING PETALS/LEAVES + NIGHTTIME GHIBLI FIREFLIES (Summer/Spring)!
 *   - ZERO boats / ZERO kayaks!
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand  = (a, b) => a + Math.random() * (b - a);

const HORIZON_Y = 0.685;

// Authentic Kazuo Oga seasonal particle color palettes
const SPRING_PALETTE      = ['#FCE0E9', '#F8BDD0', '#F3A1BE', '#FFEBF0', '#E88EAC'];
const SUMMER_LEAF_PALETTE = ['#7DB456', '#5F9A44', '#A4C860', '#488240'];
const AUTUMN_PALETTE      = ['#D8482A', '#E67A2E', '#F0B23A', '#B82E24', '#C95A28', '#E09630'];

// Exact 36 hand-placed articulated hand-painted foliage tufts across the canopy rim & 'ke la' gaps!
// Format: [treeU, treeV, clusterCellIdx, sizeNorm, pivotX, pivotY, stiffness, damping, sailArea]
// Cells 0..8 & 10 match each exact lighting zone of our 1024x1024 Kazuo Oga paintings!
const SPRIG_LAYOUT = [
  // Far-left sweeping overhanging sunlit boughs (highest wind whip & visible leaf-gap opening!)
  [0.095, 0.485, 0, 0.145,  0.30,  0.14, 15.0, 2.3, 1.35],
  [0.145, 0.545, 0, 0.130,  0.28,  0.08, 17.0, 2.4, 1.25],
  [0.165, 0.415, 1, 0.150,  0.28,  0.18, 16.5, 2.5, 1.20],
  [0.235, 0.455, 1, 0.145,  0.25,  0.16, 18.0, 2.6, 1.15],
  [0.245, 0.355, 2, 0.140,  0.24,  0.20, 19.0, 2.7, 1.10],
  // Upper-left golden sunlit crown silhouette
  [0.265, 0.255, 2, 0.155,  0.26,  0.22, 16.0, 2.4, 1.30],
  [0.335, 0.185, 2, 0.150,  0.22,  0.28, 17.5, 2.5, 1.25],
  [0.395, 0.145, 3, 0.150,  0.14,  0.32, 18.5, 2.6, 1.20],
  [0.465, 0.105, 4, 0.150,  0.06,  0.34, 17.0, 2.5, 1.28],
  [0.545, 0.085, 4, 0.155,  0.00,  0.34, 16.5, 2.4, 1.30],
  [0.625, 0.115, 5, 0.145, -0.08,  0.32, 18.0, 2.6, 1.18],
  [0.705, 0.135, 5, 0.150, -0.14,  0.30, 19.0, 2.7, 1.15],
  // Upper-right & outer-right cool shaded crown
  [0.795, 0.175, 6, 0.150, -0.22,  0.26, 20.0, 2.8, 1.10],
  [0.865, 0.235, 6, 0.145, -0.26,  0.22, 19.5, 2.7, 1.12],
  [0.915, 0.315, 7, 0.140, -0.30,  0.16, 18.0, 2.5, 1.22],
  [0.945, 0.405, 7, 0.135, -0.30,  0.10, 17.5, 2.5, 1.20],
  // Mid-canopy front sunlit tufts (create true 3D depth parallax over inner dark branches!)
  [0.345, 0.305, 3, 0.140,  0.20,  0.20, 21.0, 2.9, 1.05],
  [0.435, 0.255, 3, 0.145,  0.16,  0.24, 22.0, 3.0, 1.00],
  [0.515, 0.215, 4, 0.140,  0.10,  0.26, 23.0, 3.1, 0.96],
  [0.615, 0.225, 5, 0.140,  0.02,  0.26, 22.5, 3.0, 0.95],
  [0.735, 0.265, 6, 0.135, -0.12,  0.22, 23.5, 3.1, 0.92],
  [0.415, 0.395, 8, 0.145,  0.22,  0.18, 20.5, 2.8, 1.08],
  [0.495, 0.365, 8, 0.140,  0.18,  0.20, 21.5, 2.9, 1.04],
  [0.575, 0.325, 8, 0.135,  0.12,  0.22, 22.5, 3.0, 0.98],
  [0.315, 0.475, 1, 0.135,  0.26,  0.14, 18.5, 2.6, 1.16],
  // Lower-left hanging shaded boughs overhanging the mirror lake!
  [0.345, 0.615, 10, 0.145,  0.26, -0.10, 14.5, 2.2, 1.38],
  [0.425, 0.655, 10, 0.135,  0.22, -0.14, 15.5, 2.3, 1.32],
  [0.475, 0.565, 8,  0.130,  0.20, -0.06, 18.5, 2.6, 1.15],
  [0.245, 0.535, 0,  0.125,  0.28,  0.04, 16.0, 2.3, 1.28],
  [0.395, 0.515, 1,  0.130,  0.22,  0.06, 19.5, 2.7, 1.10],
  // Delicate outer silhouette edge accent tufts (maximize crisp rustling 'ke la' visibility!)
  [0.195, 0.295, 2,  0.120,  0.28,  0.20, 14.0, 2.1, 1.42],
  [0.295, 0.155, 3,  0.125,  0.20,  0.28, 15.0, 2.2, 1.36],
  [0.585, 0.065, 4,  0.120,  0.00,  0.34, 14.5, 2.2, 1.40],
  [0.755, 0.115, 5,  0.125, -0.16,  0.30, 16.0, 2.4, 1.28],
  [0.885, 0.185, 6,  0.120, -0.26,  0.24, 15.5, 2.3, 1.30],
  [0.895, 0.455, 7,  0.125, -0.28,  0.08, 16.5, 2.4, 1.24]
];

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

// Shared deterministic traveling wind-gust wave (100% synchronized with evalTreeWindGust in alpinelake-shader.js!)
function evalTreeWindGust(tuvX, tuvY, flowT) {
  const wavePos = tuvX * 3.4 + tuvY * 0.95 + flowT * 1.42;
  const primary = 0.5 + 0.5 * Math.sin(wavePos);
  const swell   = 0.5 + 0.5 * Math.sin(wavePos * 0.43 + 1.85);
  const gustEnv = Math.pow(primary * 0.62 + swell * 0.38, 1.75);
  const eddy    = 0.22 * Math.sin(tuvX * 9.5 + flowT * 2.35) * Math.cos(tuvY * 7.8 - flowT * 1.65);
  return 0.22 + gustEnv * 0.95 + eddy;
}

export function createAlpineLakeActorsController(gl, onReady) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d', { alpha: true });
  const actorsTexture = createDynamicTexture(gl);

  let viewW = 1280;
  let viewH = 720;
  let scale = 0.75;
  let lastSimT = 0;

  // Load 3 genuine hand-painted Kazuo Oga foliage cluster atlases (Spring / Summer / Autumn)
  const clusterImgs = [null, null, null];
  ['spring', 'summer', 'autumn'].forEach((name, idx) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      clusterImgs[idx] = img;
      onReady?.();
    };
    img.onerror = () => console.warn('[alpinelake] cluster atlas failed:', name);
    img.src = `assets/alpinelake-clusters-${name}.webp?v=al4`;
  });

  // Build 36 spring-damper articulated foliage sprig physics bodies!
  // Each sprig has an authentic organic retention threshold (outer windward tips shed first; inner crown holds longer!)
  const sprigs = SPRIG_LAYOUT.map((spec, i) => {
    const distFromPivot = Math.hypot(spec[0] - 0.78, spec[1] - 0.65);
    // Outer tips ~0.18..0.52, inner crown ~0.48..0.90 (with organic stagger so clusters shed naturally one by one!)
    const baseRet = clamp(0.88 - distFromPivot * 0.72 + ((i * 0.293) % 0.26) - 0.13, 0.12, 0.94);
    return {
      tu: spec[0],
      tv: spec[1],
      cell: spec[2],
      size: spec[3],
      px: spec[4],
      py: spec[5],
      k: spec[6],
      c: spec[7],
      sail: spec[8],
      retention: baseRet,
      shedBurstDone: false,
      theta: 0,
      omega: 0,
      flutterPhase: (i * 1.6180339) % (Math.PI * 2),
      shedCooldown: rand(0.2, 2.0)
    };
  });

  // Real physical canopy fullness state (1.0 = full lush foliage -> progressively thins as leaves fall!)
  let canopyFullness = 1.0;
  let lifePhase = 'shedding'; // 'shedding' -> 'resting' -> 'regrowing'
  let restTimer = 0;
  let lastSeasonKey = -1;

  function resetCanopy() {
    canopyFullness = 1.0;
    lifePhase = 'shedding';
    restTimer = 0;
    for (let i = 0; i < sprigs.length; i++) sprigs[i].shedBurstDone = false;
  }

  // Pool of airborne seasonal particles (petals / leaves / snowflakes)
  const MAX_AIR = 145;
  const air = [];
  const ripples = [];
  const floaters = [];

  // Pool of warm nighttime Ghibli fireflies (Summer & warm Spring evenings!)
  const MAX_FIREFLIES = 28;
  const fireflies = [];

  function getTreeBox() {
    const aspect = viewW / Math.max(1, viewH);
    const h = 1.02;
    const w = Math.min(0.82, h / Math.max(0.85, aspect));
    return { x: 1.0 - w, y: 1.0 - h, w, h };
  }

  function pickDominantSeason(sw) {
    const r = Math.random();
    if (r < sw[0]) return 0;
    if (r < sw[0] + sw[1]) return 1;
    if (r < sw[0] + sw[1] + sw[2]) return 2;
    return 3;
  }

  function spawnAirParticle(p, sw, scatterInitial = false, originUV = null, gustBoost = 1.0) {
    const kind = pickDominantSeason(sw);
    const box = getTreeBox();
    p.kind = kind;
    p.phase = rand(0, Math.PI * 2);
    p.spinSpeed = rand(1.4, 3.6) * (Math.random() < 0.5 ? 1 : -1);
    p.rot = rand(0, Math.PI * 2);
    p.swayFreq = rand(1.0, 2.3);
    p.swayAmp = rand(0.014, 0.036);
    p.age = 0;

    if (kind === 3) {
      const fromTree = originUV !== null || Math.random() < 0.38;
      p.u = originUV ? originUV.u : (scatterInitial ? rand(-0.04, 1.04) : (fromTree ? box.x + rand(0.10, 0.96) * box.w : rand(-0.02, 1.08)));
      p.v = originUV ? originUV.v : (scatterInitial ? rand(-0.04, 0.96) : (fromTree ? rand(0.10, 0.58) : rand(-0.08, -0.01)));
      p.vx = rand(-0.032, -0.009) * gustBoost;
      p.vy = rand(0.040, 0.088);
      p.size = rand(1.8, 4.8);
      p.color = Math.random() < 0.7 ? '#FFFFFF' : '#E3F0FC';
      p.alpha = rand(0.52, 0.92);
      p.life = rand(11, 20);
      p.canLand = Math.random() < 0.16;
    } else if (kind === 0) {
      if (originUV) {
        p.u = originUV.u; p.v = originUV.v;
      } else if (scatterInitial) {
        p.u = rand(0.08, 0.98); p.v = rand(0.10, 0.88);
      } else {
        p.u = box.x + rand(0.08, 0.94) * box.w; p.v = rand(0.08, 0.62);
      }
      p.vx = rand(-0.072, -0.028) * gustBoost;
      p.vy = rand(0.024, 0.060);
      p.size = rand(3.6, 7.2);
      p.color = SPRING_PALETTE[(Math.random() * SPRING_PALETTE.length) | 0];
      p.alpha = rand(0.76, 0.98);
      p.life = rand(8, 16);
      p.canLand = Math.random() < 0.34;
    } else if (kind === 2) {
      if (originUV) {
        p.u = originUV.u; p.v = originUV.v;
      } else if (scatterInitial) {
        p.u = rand(0.06, 0.98); p.v = rand(0.10, 0.88);
      } else {
        p.u = box.x + rand(0.06, 0.94) * box.w; p.v = rand(0.08, 0.64);
      }
      p.vx = rand(-0.068, -0.024) * gustBoost;
      p.vy = rand(0.030, 0.072);
      p.size = rand(4.8, 9.2);
      p.color = AUTUMN_PALETTE[(Math.random() * AUTUMN_PALETTE.length) | 0];
      p.alpha = rand(0.82, 0.98);
      p.life = rand(8, 15);
      p.shape = Math.random() < 0.65 ? 0 : 1;
      p.canLand = Math.random() < 0.36;
    } else {
      const isMote = originUV ? false : Math.random() < 0.52;
      p.isMote = isMote;
      if (originUV) {
        p.u = originUV.u; p.v = originUV.v;
      } else if (scatterInitial) {
        p.u = rand(0.08, 0.98); p.v = rand(0.10, 0.84);
      } else {
        p.u = box.x + rand(0.06, 0.94) * box.w; p.v = rand(0.10, 0.64);
      }
      p.vx = (isMote ? rand(-0.032, -0.010) : rand(-0.060, -0.022)) * gustBoost;
      p.vy = isMote ? rand(-0.008, 0.016) : rand(0.026, 0.056);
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
    const box = getTreeBox();
    for (let i = 0; i < MAX_FIREFLIES; i++) {
      fireflies.push({
        u: box.x - 0.14 + Math.random() * (box.w + 0.12),
        v: rand(0.28, 0.86),
        vx: rand(-0.014, 0.010),
        vy: rand(-0.009, 0.009),
        phase: rand(0, Math.PI * 2),
        pulseFreq: rand(1.2, 2.5),
        size: rand(2.2, 4.2)
      });
    }
  }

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

  // Forward elastic cantilever bend matching alpinelake-shader.js (exact inverse sign, Jacobian-safe!)
  function computeBentAnchor(tu, tv, flowT, woodFlex) {
    const rx = tu - 0.80;
    const ry = tv - 0.82;
    const dist = Math.hypot(rx * 1.05, ry);
    const reach = clamp((dist - 0.08) / 0.78, 0, 1);
    const gust = evalTreeWindGust(tu, tv, flowT);
    const bendAngle = (gust - 0.50) * 0.026 * reach * reach * woodFlex;
    // Shader samples +bendAngle (inverse) -> forward visible tree rotates by -bendAngle!
    const a = -bendAngle;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const bX = Math.sin(flowT * 2.05 + tv * 4.2 - tu * 3.1) * 0.0022 * reach * gust * woodFlex;
    const bY = Math.cos(flowT * 2.35 - tu * 3.6 + tv * 2.8) * 0.0014 * reach * gust * woodFlex;
    return {
      tu: 0.80 + (rx * ca - ry * sa) - bX,
      tv: 0.82 + (rx * sa + ry * ca) - bY,
      gust,
      reach
    };
  }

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
    ctx.fillStyle = 'rgba(255, 250, 252, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-sz * 0.16, -sz * 0.15, sz * 0.28, sz * 0.45, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLeaf(x, y, sz, rot, tumble, color, alpha, isMaple) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1.0, 0.26 + 0.74 * Math.abs(Math.cos(tumble)));
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (isMaple) {
      const pts = [
        [0, -1.05], [0.22, -0.45], [0.88, -0.52], [0.42, -0.05],
        [0.72, 0.55], [0.16, 0.36], [0, 0.82], [-0.16, 0.36],
        [-0.72, 0.55], [-0.42, -0.05], [-0.88, -0.52], [-0.22, -0.45]
      ];
      ctx.moveTo(pts[0][0] * sz, pts[0][1] * sz);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * sz, pts[i][1] * sz);
      ctx.closePath();
    } else {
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

    const dt = clamp(simT - lastSimT, 0, 0.05);
    lastSimT = simT;
    const fDt = dt * flow;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const cw = canvas.width;
    const ch = canvas.height;
    const box = getTreeBox();
    const treeWpx = box.w * cw;
    const treeHpx = box.h * ch;
    const woodFlex = 1.0 - sw[3] * 0.44;
    const leafyVis = clamp(1.0 - sw[3], 0, 1);

    // ---- 0. LIVE PHYSICAL CANOPY SHEDDING & NATURAL REGROWTH CYCLE! ----
    // When user switches season, greet them with 100% fresh lush canopy before progressive shedding begins.
    let domSeason = 0;
    for (let k = 1; k < 4; k++) if (sw[k] > sw[domSeason]) domSeason = k;
    if (lastSeasonKey !== -1 && domSeason !== lastSeasonKey) {
      resetCanopy();
    }
    lastSeasonKey = domSeason;

    const gustCenter = evalTreeWindGust(0.45, 0.36, flowT);
    // Target floor per season: Autumn sheds down to 12% bare twigs, Spring to 22% airy late-bloom, Summer to 62%!
    const seasonFloor = sw[0] * 0.22 + sw[1] * 0.62 + sw[2] * 0.12 + sw[3] * 1.00;
    // Base shedding speed (leaves actually deplete faster during strong gusts & higher foliageFall setting!)
    const seasonRate  = sw[0] * 0.017 + sw[1] * 0.008 + sw[2] * 0.022 + sw[3] * 0.0;

    if (foliageFall <= 0.01 || sw[3] > 0.85) {
      // No leaf-fall enabled (or Winter snow) -> smoothly restore full canopy readiness
      canopyFullness = Math.min(1.0, canopyFullness + dt * 0.18);
      lifePhase = 'shedding';
      restTimer = 0;
      if (canopyFullness > 0.96) {
        for (let i = 0; i < sprigs.length; i++) sprigs[i].shedBurstDone = false;
      }
    } else if (fDt > 0.0002) {
      if (lifePhase === 'shedding') {
        const gustFactor = 0.55 + 0.90 * gustCenter;
        canopyFullness -= seasonRate * clamp(foliageFall, 0.2, 1.6) * gustFactor * fDt;
        if (canopyFullness <= seasonFloor) {
          canopyFullness = seasonFloor;
          lifePhase = 'resting';
          restTimer = 0;
        }
      } else if (lifePhase === 'resting') {
        // Serene contemplative pause admiring the thinned bare wooden branches (~9s)
        restTimer += fDt;
        if (restTimer >= 9.0) {
          lifePhase = 'regrowing';
        }
      } else {
        // Graceful Miyazaki re-budding rebirth back to 100% lush foliage (~14s)
        canopyFullness += 0.065 * fDt;
        if (canopyFullness >= 1.0) {
          canopyFullness = 1.0;
          lifePhase = 'shedding';
          for (let i = 0; i < sprigs.length; i++) sprigs[i].shedBurstDone = false;
        }
      }
    }

    // ---- 1. SIMULATE & DRAW 36 ARTICULATED SPRING-DAMPER FOLIAGE SPRIGS! ----
    // Real Hooke's Law spring-damper physics + real per-sprig shedding!
    // Each hand-painted leaf cluster pivots crisply with ZERO UV smearing; when canopyFullness drops
    // past a sprig's retention threshold, it bursts loose petals/leaves and vanishes off the bare twig!
    const gustShedEvents = [];
    const physDt = Math.min(0.032, fDt);

    for (let i = 0; i < sprigs.length; i++) {
      const sp = sprigs[i];
      const bent = computeBentAnchor(sp.tu, sp.tv, flowT, woodFlex);
      const sprigAlpha = smoothstep(sp.retention - 0.07, sp.retention + 0.06, canopyFullness);

      if (physDt > 0.0002) {
        const turb = Math.sin(flowT * (4.2 + (i % 7) * 0.65) + sp.flutterPhase) * 0.48
                   + Math.cos(flowT * (7.1 + (i % 5) * 0.80) - sp.flutterPhase * 1.4) * 0.28;
        const torque = -((bent.gust - 0.35) * 2.45 + turb * (0.45 + bent.gust * 0.85)) * sp.sail;
        const accel = torque - sp.k * sp.theta - sp.c * sp.omega;
        sp.omega = clamp(sp.omega + accel * physDt, -4.5, 4.5);
        sp.theta = clamp(sp.theta + sp.omega * physDt, -0.36, 0.28);

        // Trigger a visible multi-leaf shedding burst the exact moment this cluster sheds off the branch!
        if (lifePhase === 'shedding' && !sp.shedBurstDone && canopyFullness <= sp.retention + 0.02 && foliageFall > 0.05) {
          sp.shedBurstDone = true;
          const burstN = 3;
          for (let b = 0; b < burstN; b++) {
            gustShedEvents.push({
              u: box.x + (bent.tu + rand(-0.025, 0.025)) * box.w,
              v: box.y + (bent.tv + rand(-0.025, 0.025)) * box.h,
              gust: clamp(1.05 + bent.gust * 0.55, 1.0, 1.75)
            });
          }
        }

        // Ongoing gust-coupled leaf shedding while this sprig still holds leaves!
        sp.shedCooldown -= physDt;
        if (sprigAlpha > 0.25 && foliageFall > 0.05 && sp.shedCooldown <= 0 && bent.gust > 0.75 && Math.abs(sp.omega) > 0.28 && gustShedEvents.length < 6) {
          sp.shedCooldown = rand(1.6, 4.0) / clamp(foliageFall, 0.35, 1.5);
          gustShedEvents.push({
            u: box.x + bent.tu * box.w,
            v: box.y + bent.tv * box.h,
            gust: clamp(0.95 + bent.gust * 0.55, 1.0, 1.65)
          });
        }
      }

      if (leafyVis <= 0.01 || sprigAlpha <= 0.01) continue;

      const cx = (box.x + bent.tu * box.w) * cw;
      const cy = (box.y + bent.tv * box.h) * ch;
      // Sprig gently shrinks slightly right as its last leaves fall off!
      const shrink = 0.72 + 0.28 * sprigAlpha;
      const drawW = sp.size * treeWpx * shrink;
      const drawH = sp.size * treeHpx * shrink;
      const pivX = sp.px * drawW;
      const pivY = sp.py * drawH;

      const twistScaleX = 1.0 - Math.abs(sp.theta) * 0.22 + Math.sin(flowT * 5.8 + sp.flutterPhase) * 0.032 * bent.gust;
      const twistScaleY = 1.0 + Math.sin(sp.theta) * 0.08 + Math.cos(flowT * 6.4 + sp.flutterPhase) * 0.028 * bent.gust;

      const cellCol = sp.cell % 4;
      const cellRow = (sp.cell / 4) | 0;
      const sx = cellCol * 256;
      const sy = cellRow * 256;

      ctx.save();
      ctx.translate(cx + pivX, cy + pivY);
      ctx.rotate(sp.theta);
      ctx.scale(twistScaleX, twistScaleY);

      for (let sIdx = 0; sIdx < 3; sIdx++) {
        const wSeas = sw[sIdx];
        const cImg = clusterImgs[sIdx];
        if (wSeas <= 0.015 || !cImg) continue;
        ctx.globalAlpha = clamp(wSeas * 0.90 * leafyVis * sprigAlpha, 0, 0.92);
        ctx.drawImage(cImg, sx, sy, 256, 256, -drawW * 0.5 - pivX, -drawH * 0.5 - pivY, drawW, drawH);
      }
      ctx.restore();
    }

    // ---- 2. Update & Draw Lake-Surface Touchdown Ripple Rings + Floating Petals/Leaves ----
    const ringRgb = night > 0.5 ? '170, 214, 246' : (sunset > 0.4 ? '255, 212, 174' : '242, 250, 255');
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.age += fDt;
      if (r.age >= r.life) {
        ripples.splice(i, 1);
        continue;
      }
      if (r.age < 0) continue;
      const p = r.age / r.life;
      const lf = 1.0 - p;
      const rx = (3.0 + p * r.maxR) * scale;
      const ry = rx * 0.22;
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
      ctx.save();
      ctx.globalAlpha = fade * 0.28;
      ctx.fillStyle = fl.color;
      ctx.beginPath();
      ctx.ellipse(fx, fy + 2.2 * scale, sz * 0.9, sz * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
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

    // ---- 3. Update & Draw Airborne Seasonal Petals / Leaves / Snowflakes ----
    // Physically realistic: falling leaf count naturally scales with remaining leaves on the tree (except Winter snow)!
    const remainingSupply = sw[3] > 0.5 ? 1.0 : clamp((canopyFullness - seasonFloor + 0.08) / (1.0 - seasonFloor + 0.08), 0.10, 1.0);
    const activePhaseScale = (sw[3] > 0.5 || lifePhase === 'shedding') ? 1.0 : (lifePhase === 'resting' ? 0.16 : 0.22);
    const seasonDensity = sw[0] * 0.82 + sw[1] * 0.40 + sw[2] * 0.78 + sw[3] * 1.00;
    const activeCount = foliageFall <= 0.01 ? 0 : Math.min(MAX_AIR, Math.round(MAX_AIR * clamp(foliageFall * 0.84 * seasonDensity * remainingSupply * activePhaseScale, 0, 1)));

    // Inject gust-shed particles directly into any recycled/oldest air slots!
    let shedCursor = 0;
    const gustGlobal = evalTreeWindGust(0.45, 0.40, flowT);

    for (let i = 0; i < activeCount; i++) {
      const p = air[i];
      p.age += fDt;

      const kindWeight = sw[p.kind] ?? 0;
      const seasonalFade = clamp(kindWeight * 1.45, 0, 1);
      if (kindWeight < 0.04 && p.age > 0.6) {
        const ev = gustShedEvents[shedCursor++];
        spawnAirParticle(p, sw, false, ev || null, ev ? ev.gust : 1.0);
        continue;
      }

      const localGust = 0.75 + 0.65 * gustGlobal;
      const swayX = Math.sin(flowT * p.swayFreq + p.phase) * p.swayAmp;
      const flutterY = Math.cos(flowT * (p.swayFreq * 1.35) + p.phase) * (p.swayAmp * 0.45);
      p.u += (p.vx * localGust + swayX * 0.55) * fDt;
      p.v += (p.vy + flutterY * 0.45) * fDt;
      p.rot += p.spinSpeed * fDt;

      const overOpenWater = p.u < (box.x + box.w * 0.36) && p.v >= p.landV && p.v > HORIZON_Y + 0.025;
      if (p.canLand && overOpenWater && fDt > 0.0005) {
        if (ripples.length < 28) {
          ripples.push({ u: p.u, v: p.v, age: 0, life: 2.6, maxR: p.kind === 3 ? 11 : 22 });
          if (p.kind !== 3) {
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
        const ev = gustShedEvents[shedCursor++];
        spawnAirParticle(p, sw, false, ev || null, ev ? ev.gust : 1.0);
        continue;
      }

      if (p.age >= p.life || p.u < -0.06 || p.v > 1.05 || p.v < -0.14) {
        const ev = gustShedEvents[shedCursor++];
        spawnAirParticle(p, sw, false, ev || null, ev ? ev.gust : 1.0);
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
        const g = ctx.createRadialGradient(px, py, 0, px, py, sz * 1.15);
        g.addColorStop(0.0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(235, 246, 255, ${(alpha * 0.62).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(220, 240, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, sz * 1.15, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.isMote) {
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

    // ---- 4. Magical Studio Ghibli Night Fireflies (Summer & Warm Spring Nights!) ----
    const fireflyVis = clamp((sw[1] * 1.0 + sw[0] * 0.45) * smoothstep(0.18, 0.72, night) * clamp(foliageFall, 0, 1.35), 0, 1.2);
    if (fireflyVis > 0.01) {
      const fCount = Math.min(MAX_FIREFLIES, Math.round(MAX_FIREFLIES * Math.min(1, fireflyVis)));
      for (let i = 0; i < fCount; i++) {
        const f = fireflies[i];
        f.u += (f.vx + Math.sin(flowT * 0.7 + f.phase) * 0.012) * fDt;
        f.v += (f.vy + Math.cos(flowT * 0.9 + f.phase * 1.3) * 0.008) * fDt;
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
    getCanopyFullness: () => canopyFullness,
    resetCanopy,
    resize,
    updateAndRender
  };
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
