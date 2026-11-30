/**
 * Summer Surf Cove Actors Controller — Hand-Painted Surfboards, Submerged Sea Turtles & Starfish
 * Maintains two synchronized GPU canvas textures composited cleanly inside `surf-shader.js`:
 *   1. `underTexture`   — Peaceful emerald sea turtles + soft seabed shadows swimming UNDER the
 *                         translucent turquoise water & breaking white gouache lace waves!
 *   2. `surfaceTexture` — Colorful hand-painted top-down surfboards bobbing on the swells, catching
 *                         periodic incoming waves with white gouache foam wakes, plus tiny matte
 *                         coral starfish resting quietly on dry sunlit sand.
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp  = (a, b, t) => a + (b - a) * t;
const rand  = (seed) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

// 2x2 atlas layout (1024x1024): 0=white-blue board, 1=coral-red board, 2=amber-wood board, 3=sea turtle
const ATLAS_CELLS = [
  { sx: 0,   sy: 0,   sw: 512, sh: 512 },
  { sx: 512, sy: 0,   sw: 512, sh: 512 },
  { sx: 0,   sy: 512, sw: 512, sh: 512 },
  { sx: 512, sy: 512, sw: 512, sh: 512 }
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

export function createSurfActorsController(gl, onReady) {
  const underCanvas   = document.createElement('canvas');
  const surfaceCanvas = document.createElement('canvas');
  underCanvas.width = 640;
  underCanvas.height = 360;
  surfaceCanvas.width = 640;
  surfaceCanvas.height = 360;

  const uCtx = underCanvas.getContext('2d', { alpha: true });
  const sCtx = surfaceCanvas.getContext('2d', { alpha: true });

  const underTexture   = createDynamicTexture(gl);
  const surfaceTexture = createDynamicTexture(gl);

  let atlasImg = null;
  let atlasReady = false;
  let viewW = 1280;
  let viewH = 720;
  let scale = 0.5;
  let lastSimT = 0;

  // Dynamic actor pools rebuilt cleanly when screen/icon layout changes
  const boards   = [];
  const turtles  = [];
  const starfish = [];

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    atlasImg = img;
    atlasReady = true;
    onReady?.();
  };
  img.onerror = () => {
    console.warn('[surf] actors atlas failed to load');
  };
  img.src = 'assets/surf-actors-atlas.webp?v=surf1';

  function resize(W, H, dpr = 1) {
    viewW = Math.max(1, W);
    viewH = Math.max(1, H);
    // Crisp half-to-native offscreen buffer capped at 1440px wide for silky 60fps uploads
    const targetW = Math.min(1440, Math.max(640, Math.round(viewW * Math.min(dpr, 1.15))));
    const targetH = Math.max(360, Math.round(targetW * (viewH / viewW)));
    scale = targetW / viewW;
    if (underCanvas.width !== targetW || underCanvas.height !== targetH) {
      underCanvas.width = targetW;
      underCanvas.height = targetH;
      surfaceCanvas.width = targetW;
      surfaceCanvas.height = targetH;
    }
  }

  /**
   * Places surfboards in the cerulean/turquoise surf band, turtles in the clear mid-shallows,
   * and tiny matte starfish on dry sunlit beach sand using the live shore SDF sampler.
   */
  function layout(sampleShore, sampleGrad) {
    boards.length = 0;
    turtles.length = 0;
    starfish.length = 0;

    const minDim = Math.min(viewW, viewH);
    const boardSize = clamp(minDim * 0.068, 42, 74);
    const turtleSize = clamp(minDim * 0.095, 58, 96);

    // 1. Pick 5 well-spaced surfboard anchors in the surf zone (sShore in [-210..-45])
    const boardCandidates = [];
    const cols = 14, rows = 9;
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const x = (c + (rand(c * 13 + r * 7) - 0.5) * 0.55) * (viewW / cols);
        const y = (r + (rand(c * 29 + r * 11) - 0.5) * 0.55) * (viewH / rows);
        const s = sampleShore(x, y);
        if (s < -42 && s > -230) {
          const score = 1.0 - Math.abs(s + 108) / 130;
          boardCandidates.push({ x, y, s, score: score + rand(c * 5 + r * 19) * 0.28 });
        }
      }
    }
    boardCandidates.sort((a, b) => b.score - a.score);

    const minSep = Math.max(125, minDim * 0.16);
    const boardTypes = [0, 1, 2, 0, 1]; // white, coral-red, honey-wood, white, coral-red
    for (const cand of boardCandidates) {
      if (boards.length >= 5) break;
      if (boards.some((b) => Math.hypot(b.baseX - cand.x, b.baseY - cand.y) < minSep)) continue;
      const g = sampleGrad(cand.x, cand.y);
      // Point nose slightly toward shore or slightly angled into the swell
      const baseAngle = Math.atan2(g.y, g.x) + Math.PI * 0.5 + (rand(boards.length * 17.3) - 0.5) * 0.55;
      boards.push({
        type: boardTypes[boards.length % boardTypes.length],
        baseX: cand.x,
        baseY: cand.y,
        x: cand.x,
        y: cand.y,
        nx: g.x,
        ny: g.y,
        size: boardSize * (0.86 + rand(boards.length * 9.1) * 0.28),
        angle: baseAngle,
        phase: rand(boards.length * 31.7) * Math.PI * 2,
        rideCycle: 14 + rand(boards.length * 43.3) * 11,
        rideOffset: rand(boards.length * 59.1) * 20,
        canRide: boards.length < 3, // 3 boards periodically catch a wave & glide gently shoreward!
        wake: []
      });
    }

    // 2. Place 2 serene submerged sea turtles gliding gracefully along the turquoise band
    const turtleCandidates = [];
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const x = (c + 0.5) * (viewW / cols);
        const y = (r + 0.5) * (viewH / rows);
        const s = sampleShore(x, y);
        if (s < -48 && s > -185) {
          const score = 1.0 - Math.abs(s + 95) / 100 + rand(c * 37 + r * 53) * 0.25;
          turtleCandidates.push({ x, y, s, score });
        }
      }
    }
    turtleCandidates.sort((a, b) => b.score - a.score);
    for (const cand of turtleCandidates) {
      if (turtles.length >= 2) break;
      if (turtles.some((t) => Math.hypot(t.x - cand.x, t.y - cand.y) < minDim * 0.34)) continue;
      const g = sampleGrad(cand.x, cand.y);
      // Swim parallel to the shoreline contour!
      const dir = turtles.length === 0 ? 1 : -1;
      const tx = -g.y * dir;
      const ty =  g.x * dir;
      turtles.push({
        x: cand.x,
        y: cand.y,
        vx: tx,
        vy: ty,
        speed: 14 + turtles.length * 4,
        size: turtleSize * (turtles.length === 0 ? 1.0 : 0.78),
        phase: rand(turtles.length * 71.3) * Math.PI * 2,
        dir
      });
    }

    // 3. Place 3 tiny matte coral starfish resting quietly on dry sunlit sand (sShore > 52)
    const sandCandidates = [];
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const x = (c + (rand(c * 19 + r * 3) - 0.5) * 0.6) * (viewW / cols);
        const y = (r + (rand(c * 7 + r * 23) - 0.5) * 0.6) * (viewH / rows);
        const s = sampleShore(x, y);
        if (s > 56 && x > 40 && x < viewW - 40 && y > 40 && y < viewH - 40) {
          sandCandidates.push({ x, y, score: rand(c * 41 + r * 17) });
        }
      }
    }
    sandCandidates.sort((a, b) => b.score - a.score);
    const starColors = ['#d96b52', '#e49a5a', '#c95b63'];
    for (const cand of sandCandidates) {
      if (starfish.length >= 3) break;
      if (starfish.some((st) => Math.hypot(st.x - cand.x, st.y - cand.y) < 140)) continue;
      starfish.push({
        x: cand.x,
        y: cand.y,
        r: 9 + rand(starfish.length * 13.7) * 5,
        rot: rand(starfish.length * 29.3) * Math.PI * 2,
        color: starColors[starfish.length % starColors.length]
      });
    }
  }

  function drawStarfish(ctx, st) {
    ctx.save();
    ctx.translate(st.x * scale, st.y * scale);
    const rr = st.r * scale;
    // Soft directional sand shadow along -LIGHT = (+0.60, +0.80)
    ctx.save();
    ctx.translate(rr * 0.28, rr * 0.36);
    ctx.rotate(st.rot);
    ctx.fillStyle = 'rgba(135, 112, 74, 0.28)';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? rr * 1.05 : rr * 0.42;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Matte hand-painted coral starfish
    ctx.rotate(st.rot);
    ctx.fillStyle = st.color;
    ctx.strokeStyle = 'rgba(110, 48, 36, 0.55)';
    ctx.lineWidth = Math.max(0.8, 1.0 * scale);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? rr : rr * 0.38;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tiny creamy watercolor dot center
    ctx.fillStyle = 'rgba(255, 244, 224, 0.65)';
    ctx.beginPath();
    ctx.arc(0, 0, rr * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function updateAndRender(simT, waveT, sampleShore, sampleGrad, opts = {}) {
    const showSurfers = opts.showSurfers ?? 1;
    const showTurtles = opts.showTurtles ?? 1;
    const showBeachDecor = opts.showBeachDecor ?? 1;
    const flow = opts.flow ?? 1.0;

    const dt = clamp(simT - lastSimT, 0, 0.08);
    lastSimT = simT;

    uCtx.clearRect(0, 0, underCanvas.width, underCanvas.height);
    sCtx.clearRect(0, 0, surfaceCanvas.width, surfaceCanvas.height);

    // ---- 1. Underwater Layer: Serene Submerged Emerald Sea Turtles ----
    if (showTurtles >= 0.5 && atlasReady && turtles.length) {
      const cell = ATLAS_CELLS[3];
      for (const tu of turtles) {
        const stepDist = tu.speed * flow * dt;
        const sNow = sampleShore(tu.x, tu.y);
        const g = sampleGrad(tu.x, tu.y); // points toward shore (+s)
        // Steer gently to hug the ideal turquoise channel depth (s around -98px)
        const targetDepth = -98;
        const depthErr = clamp((targetDepth - sNow) / 70, -1, 1);
        const tangentX = -g.y * tu.dir;
        const tangentY =  g.x * tu.dir;
        // Desired velocity blends tangent along cove + gentle depth-keeping + organic wander
        const wander = Math.sin(simT * 0.38 + tu.phase) * 0.25;
        let dx = tangentX + g.x * (depthErr * 0.65 + wander);
        let dy = tangentY + g.y * (depthErr * 0.65 + wander);

        // Soft margin turn-back inside screen bounds
        const pad = 75;
        if (tu.x < pad) dx += 1.2;
        else if (tu.x > viewW - pad) dx -= 1.2;
        if (tu.y < pad) dy += 1.2;
        else if (tu.y > viewH - pad) dy -= 1.2;

        const dLen = Math.hypot(dx, dy) || 1;
        dx /= dLen; dy /= dLen;
        tu.vx = lerp(tu.vx, dx, clamp(dt * 2.2, 0.02, 0.2));
        tu.vy = lerp(tu.vy, dy, clamp(dt * 2.2, 0.02, 0.2));
        const vLen = Math.hypot(tu.vx, tu.vy) || 1;
        tu.vx /= vLen; tu.vy /= vLen;

        // Smooth swimming propulsion pulse (graceful flipper stroke cycle ~3.4s)
        const stroke = Math.sin(waveT * 1.85 + tu.phase);
        const glideBoost = 0.72 + 0.42 * Math.max(0, stroke);
        const nx = tu.x + tu.vx * stepDist * glideBoost;
        const ny = tu.y + tu.vy * stepDist * glideBoost;
        if (sampleShore(nx, ny) < -26) {
          tu.x = nx;
          tu.y = ny;
        } else {
          tu.dir *= -1;
        }

        const heading = Math.atan2(tu.vy, tu.vx) + Math.PI * 0.5;
        const px = tu.x * scale;
        const py = tu.y * scale;
        const sz = tu.size * scale;
        // Subtle organic breathing/flipper stretch during stroke
        const sxStretch = 1.0 + stroke * 0.045;
        const syStretch = 1.0 - stroke * 0.032;

        // Soft seabed shadow offset along -LIGHT = (+0.60, +0.80) for genuine submerged water depth!
        uCtx.save();
        uCtx.translate(px + sz * 0.22, py + sz * 0.28);
        uCtx.rotate(heading);
        uCtx.scale(sxStretch * 0.92, syStretch * 0.92);
        uCtx.fillStyle = 'rgba(6, 46, 68, 0.26)';
        uCtx.beginPath();
        uCtx.ellipse(0, 0, sz * 0.28, sz * 0.34, 0, 0, Math.PI * 2);
        uCtx.fill();
        uCtx.restore();

        // Draw hand-painted watercolor sea turtle sprite
        uCtx.save();
        uCtx.translate(px, py);
        uCtx.rotate(heading);
        uCtx.scale(sxStretch, syStretch);
        uCtx.drawImage(atlasImg, cell.sx, cell.sy, cell.sw, cell.sh, -sz * 0.5, -sz * 0.5, sz, sz);
        uCtx.restore();
      }
    }

    // ---- 2. Surface Layer: Dry-Sand Starfish + Floating Surfboards & Foam Wakes ----
    if (showBeachDecor >= 0.5 && starfish.length) {
      for (const st of starfish) {
        if (sampleShore(st.x, st.y) > 40) {
          drawStarfish(sCtx, st);
        }
      }
    }

    if (showSurfers >= 0.5 && atlasReady && boards.length) {
      for (const b of boards) {
        // Gentle ocean bob + periodic wave-ride glide toward shore & relaxed paddle back!
        const bobX = Math.sin(waveT * 0.95 + b.phase) * 7.5;
        const bobY = Math.cos(waveT * 0.78 + b.phase * 1.3) * 6.5;
        let rideShift = 0;
        let ridingSpeed = 0;

        if (b.canRide && flow > 0.05) {
          const u = ((waveT + b.rideOffset) % b.rideCycle) / b.rideCycle;
          // 0.00..0.28: catch wave & glide smoothly shoreward (+34px along normal), 0.28..0.72: gentle paddle back out
          if (u < 0.28) {
            const p = u / 0.28;
            const ease = p * p * (3 - 2 * p);
            rideShift = ease * 36.0;
            ridingSpeed = Math.sin(p * Math.PI);
          } else if (u < 0.72) {
            const p = (u - 0.28) / 0.44;
            const ease = p * p * (3 - 2 * p);
            rideShift = (1 - ease) * 36.0;
          }
        }

        const candX = b.baseX + b.nx * rideShift + bobX;
        const candY = b.baseY + b.ny * rideShift + bobY;
        // Clamp softly so board stays gracefully in open water (never beaches onto dry sand)
        if (sampleShore(candX, candY) < -24) {
          b.x = candX;
          b.y = candY;
        } else {
          b.x = b.baseX + bobX * 0.5;
          b.y = b.baseY + bobY * 0.5;
          ridingSpeed = 0;
        }

        // Record crisp matte gouache foam wake particles while gliding on a wave!
        if (ridingSpeed > 0.12 && dt > 0) {
          const tailDist = b.size * 0.36;
          const dirAngle = b.angle - Math.PI * 0.5;
          const tailX = b.x - Math.cos(dirAngle) * tailDist;
          const tailY = b.y - Math.sin(dirAngle) * tailDist;
          if (!b.wake.length || Math.hypot(tailX - b.wake[b.wake.length - 1].x, tailY - b.wake[b.wake.length - 1].y) > 4.5) {
            b.wake.push({ x: tailX, y: tailY, age: 0, life: 1.65, r: 3.4 + ridingSpeed * 3.8 });
          }
        }
        for (let i = b.wake.length - 1; i >= 0; i--) {
          b.wake[i].age += dt * Math.max(0.4, flow);
          if (b.wake[i].age >= b.wake[i].life) b.wake.splice(i, 1);
        }

        // Draw feathery matte white gouache surfboard wake trail
        for (const w of b.wake) {
          const k = w.age / w.life;
          const alpha = (1 - k) * (1 - k) * 0.72;
          const rr = w.r * (0.75 + k * 1.45) * scale;
          sCtx.fillStyle = `rgba(252, 254, 255, ${alpha.toFixed(3)})`;
          sCtx.beginPath();
          sCtx.arc(w.x * scale, w.y * scale, rr, 0, Math.PI * 2);
          sCtx.fill();
        }

        const sway = Math.sin(waveT * 1.15 + b.phase) * 0.095 + ridingSpeed * 0.08;
        const rot = b.angle + sway;
        const px = b.x * scale;
        const py = b.y * scale;
        const sz = b.size * scale;
        const cell = ATLAS_CELLS[b.type];

        // Soft directional floating shadow in clear water along -LIGHT = (+0.60, +0.80)
        sCtx.save();
        sCtx.translate(px + sz * 0.09, py + sz * 0.12);
        sCtx.rotate(rot);
        sCtx.fillStyle = 'rgba(7, 42, 74, 0.32)';
        sCtx.beginPath();
        sCtx.ellipse(0, 0, sz * 0.145, sz * 0.40, 0, 0, Math.PI * 2);
        sCtx.fill();
        sCtx.restore();

        // Crisp subtle ring of sunlit water foam hugging the board edge
        sCtx.save();
        sCtx.translate(px, py);
        sCtx.rotate(rot);
        sCtx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        sCtx.lineWidth = Math.max(1.0, 1.35 * scale);
        sCtx.beginPath();
        sCtx.ellipse(0, 0, sz * 0.16, sz * 0.43, 0, 0, Math.PI * 2);
        sCtx.stroke();

        // Hand-painted top-down surfboard sprite
        sCtx.drawImage(atlasImg, cell.sx, cell.sy, cell.sw, cell.sh, -sz * 0.5, -sz * 0.5, sz, sz);
        sCtx.restore();
      }
    }

    // Upload both offscreen layers cleanly to WebGL2 textures (premultiplied-compatible standard alpha)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

    gl.bindTexture(gl.TEXTURE_2D, underTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, underCanvas);

    gl.bindTexture(gl.TEXTURE_2D, surfaceTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, surfaceCanvas);

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  return {
    underTexture,
    surfaceTexture,
    resize,
    layout,
    updateAndRender
  };
}
