/**
 * Summer Surf Cove Actors Controller — Real-World 2-Meter Shallow Beach Micro-World
 * Zero boats or surfboards! At camera height h = 2 m looking straight down (~3 m FOV),
 * renders physically scaled natural shoreline treasures across two GPU textures:
 *   1. `underTexture`   — Submerged spiral seashells, fan scallops, smooth water-worn pebbles,
 *                         and an optional serene juvenile emerald sea turtle gliding over the
 *                         rippled sandy seabed (refracted & caustic-lit inside `surf-shader.js`!).
 *   2. `surfaceTexture` — Dry & swash-zone spiral shells, scallops, clamshell/pebble clusters,
 *                         and tiny matte coral starfish resting on the sand with crisp directional
 *                         sun shadows (dynamically wetted & washed over by incoming waves!).
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp  = (a, b, t) => a + (b - a) * t;
const rand  = (seed) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

// 2x2 seashell atlas (1024x1024): 0=spiral conch, 1=fan scallop, 2=clamshell & pebbles, 3=coral starfish
const SHELL_CELLS = [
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

  let shellsImg = null;
  let shellsReady = false;
  let turtleImg = null;
  let turtleReady = false;

  let viewW = 1280;
  let viewH = 720;
  let scale = 0.5;
  let lastSimT = 0;

  // Static seabed & beach prop pools (rebuilt cleanly on resize or icon layout shift)
  let seabedItems  = []; // submerged shells & smooth pebbles (refracted under clear water)
  let beachItems   = []; // dry & swash-zone shells, pebbles & starfish
  let pebblesUnder = []; // tiny smooth natural coastal pebbles on seabed
  let pebblesDry   = []; // tiny smooth pebbles on dry/wet sand
  let turtles      = []; // 1 serene juvenile sea turtle gliding in deeper clear turquoise water

  let surfaceDirty = true;
  let lastSurfaceFlags = '';

  const sImg = new Image();
  sImg.decoding = 'async';
  sImg.onload = () => {
    shellsImg = sImg;
    shellsReady = true;
    surfaceDirty = true;
    onReady?.();
  };
  sImg.onerror = () => console.warn('[surf] shells atlas failed to load');
  sImg.src = 'assets/surf-shells-atlas.webp?v=shell1';

  const tImg = new Image();
  tImg.decoding = 'async';
  tImg.onload = () => {
    turtleImg = tImg;
    turtleReady = true;
    onReady?.();
  };
  tImg.onerror = () => console.warn('[surf] turtle sprite failed to load');
  tImg.src = 'assets/surf-turtle.webp?v=shell1';

  function resize(W, H, dpr = 1) {
    viewW = Math.max(1, W);
    viewH = Math.max(1, H);
    const targetW = Math.min(1440, Math.max(640, Math.round(viewW * Math.min(dpr, 1.15))));
    const targetH = Math.max(360, Math.round(targetW * (viewH / viewW)));
    scale = targetW / viewW;
    if (underCanvas.width !== targetW || underCanvas.height !== targetH) {
      underCanvas.width = targetW;
      underCanvas.height = targetH;
      surfaceCanvas.width = targetW;
      surfaceCanvas.height = targetH;
      surfaceDirty = true;
    }
  }

  /**
   * Naturally scatters 2m-scale shells (4-9 cm), tiny coastal pebbles (1-3 cm),
   * coral starfish (7-10 cm), and 1 juvenile sea turtle along the live shoreline SDF.
   */
  function layout(sampleShore, sampleGrad) {
    seabedItems = [];
    beachItems = [];
    pebblesUnder = [];
    pebblesDry = [];
    turtles = [];

    const minDim = Math.min(viewW, viewH);
    const baseShell = clamp(minDim * 0.044, 26, 46); // ~4-7 cm at 2m height!
    const turtleSize = clamp(minDim * 0.115, 72, 118);

    // 1. Submerged seashells & small pebbles on the crystal-clear shallow seabed (sShore in [-175..-10])
    const underCands = [];
    const cols = 16, rows = 10;
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const x = (c + (rand(c * 17 + r * 31) - 0.5) * 0.65) * (viewW / cols);
        const y = (r + (rand(c * 23 + r * 13) - 0.5) * 0.65) * (viewH / rows);
        const s = sampleShore(x, y);
        if (s < -10 && s > -185) {
          // Favor crystal-clear shallow band (-120..-15) where shells look clearest!
          const shallowPref = 1.0 - Math.abs(s + 58) / 135;
          underCands.push({ x, y, s, score: shallowPref + rand(c * 7 + r * 43) * 0.45 });
        }
      }
    }
    underCands.sort((a, b) => b.score - a.score);
    const minShellSep = Math.max(85, minDim * 0.11);
    for (const cand of underCands) {
      if (seabedItems.length >= 10) break;
      if (seabedItems.some((it) => Math.hypot(it.x - cand.x, it.y - cand.y) < minShellSep)) continue;
      const idx = seabedItems.length;
      const type = idx === 4 ? 3 : (idx % 3); // mostly conch/scallop/clamshell+pebbles, 1 submerged starfish!
      seabedItems.push({
        type,
        isStar: type === 3,
        x: cand.x,
        y: cand.y,
        size: baseShell * (type === 3 ? 1.18 : (0.76 + rand(idx * 19.7) * 0.42)),
        rot: rand(idx * 41.3) * Math.PI * 2
      });
    }

    // 2. Dry & swash-zone seashells, clamshell/pebble clusters & starfish (sShore > -6)
    const dryCands = [];
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const x = (c + (rand(c * 37 + r * 11) - 0.5) * 0.68) * (viewW / cols);
        const y = (r + (rand(c * 13 + r * 29) - 0.5) * 0.68) * (viewH / rows);
        const s = sampleShore(x, y);
        if (s > -6 && x > 32 && x < viewW - 32 && y > 32 && y < viewH - 32) {
          // Slightly cluster near natural high-tide wrack/swash line (s in [5..95])!
          const wrackPref = 1.0 - Math.abs(s - 48) / 170;
          dryCands.push({ x, y, s, score: wrackPref + rand(c * 53 + r * 19) * 0.55 });
        }
      }
    }
    dryCands.sort((a, b) => b.score - a.score);
    for (const cand of dryCands) {
      if (beachItems.length >= 11) break;
      if (beachItems.some((it) => Math.hypot(it.x - cand.x, it.y - cand.y) < minShellSep)) continue;
      const idx = beachItems.length;
      const isStar = (idx === 2 || idx === 7) && cand.s > 34;
      const type = isStar ? 3 : (idx % 3);
      beachItems.push({
        type,
        isStar,
        x: cand.x,
        y: cand.y,
        size: baseShell * (isStar ? 1.15 : (0.74 + rand(idx * 27.1) * 0.44)),
        rot: rand(idx * 61.9) * Math.PI * 2
      });
    }

    // 3. Natural smooth water-worn beach pebbles (1-2.5 cm = 4-11 px) scattered organically near shoreline
    const pebblePalette = ['#c8bba6', '#9fa5a3', '#d9cbb3', '#8c8376', '#e4dac5', '#a99982'];
    for (let i = 0; i < 42; i++) {
      const px = 24 + rand(i * 17.3 + 5.1) * (viewW - 48);
      const py = 24 + rand(i * 31.7 + 2.9) * (viewH - 48);
      const s = sampleShore(px, py);
      if (s > -155 && s < 150) {
        const peb = {
          x: px,
          y: py,
          rx: 3.2 + rand(i * 11.9) * 5.2,
          ry: 2.4 + rand(i * 23.3) * 3.8,
          rot: rand(i * 47.1) * Math.PI,
          color: pebblePalette[i % pebblePalette.length]
        };
        if (s < -6) pebblesUnder.push(peb);
        else pebblesDry.push(peb);
      }
    }

    // 4. 1 serene juvenile green sea turtle gliding lazily in deeper clear turquoise water (sShore in [-240..-105])
    const tCands = [];
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const x = (c + 0.5) * (viewW / cols);
        const y = (r + 0.5) * (viewH / rows);
        const s = sampleShore(x, y);
        if (s < -105 && s > -245) {
          tCands.push({ x, y, s, score: 1.0 - Math.abs(s + 160) / 110 + rand(c * 41 + r * 59) * 0.25 });
        }
      }
    }
    tCands.sort((a, b) => b.score - a.score);
    if (tCands.length) {
      const pick = tCands[0];
      const g = sampleGrad(pick.x, pick.y);
      turtles.push({
        x: pick.x,
        y: pick.y,
        vx: -g.y,
        vy: g.x,
        speed: 13.5,
        size: turtleSize,
        phase: rand(73.1) * Math.PI * 2,
        dir: 1
      });
    }

    surfaceDirty = true;
  }

  function drawPebble(ctx, p, isUnder) {
    const px = p.x * scale;
    const py = p.y * scale;
    const rx = p.rx * scale;
    const ry = p.ry * scale;

    // Soft directional contact shadow along -LIGHT = (+0.60, +0.80)
    ctx.save();
    ctx.translate(px + rx * 0.28, py + rx * 0.36);
    ctx.rotate(p.rot);
    ctx.fillStyle = isUnder ? 'rgba(28, 56, 62, 0.22)' : 'rgba(116, 98, 68, 0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.04, ry * 1.04, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Smooth matte water-worn stone body + subtle top-left sunlight lift
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 240, 0.28)';
    ctx.beginPath();
    ctx.ellipse(-rx * 0.24, -ry * 0.24, rx * 0.45, ry * 0.40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawShellSprite(ctx, item, isUnder) {
    if (!shellsReady) return;
    const cell = SHELL_CELLS[item.type];
    const px = item.x * scale;
    const py = item.y * scale;
    const sz = item.size * scale;

    // Soft natural resting sand shadow offset along -LIGHT = (+0.60, +0.80)
    ctx.save();
    ctx.translate(px + sz * 0.085, py + sz * 0.115);
    ctx.rotate(item.rot);
    ctx.fillStyle = isUnder ? 'rgba(22, 54, 62, 0.24)' : 'rgba(120, 98, 66, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, sz * 0.28, sz * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp hand-painted shell/starfish sprite
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(item.rot);
    ctx.drawImage(shellsImg, cell.sx, cell.sy, cell.sw, cell.sh, -sz * 0.5, -sz * 0.5, sz, sz);
    ctx.restore();
  }

  function updateAndRender(simT, waveT, sampleShore, sampleGrad, opts = {}) {
    const showShells     = opts.showShells ?? 1;
    const showTurtles    = opts.showTurtles ?? 1;
    const showBeachDecor = opts.showBeachDecor ?? 1;
    const flow           = opts.flow ?? 1.0;

    const dt = clamp(simT - lastSimT, 0, 0.08);
    lastSimT = simT;

    // ---- 1. Surface (Dry & Swash Sand) Layer — only redraws when layout/toggles change! ----
    const surfKey = `${showShells >= 0.5 ? 1 : 0}:${showBeachDecor >= 0.5 ? 1 : 0}:${shellsReady ? 1 : 0}`;
    if (surfaceDirty || surfKey !== lastSurfaceFlags) {
      lastSurfaceFlags = surfKey;
      surfaceDirty = false;
      sCtx.clearRect(0, 0, surfaceCanvas.width, surfaceCanvas.height);

      if (showShells >= 0.5) {
        for (const p of pebblesDry) drawPebble(sCtx, p, false);
        for (const it of beachItems) {
          if (!it.isStar) drawShellSprite(sCtx, it, false);
        }
      }
      if (showBeachDecor >= 0.5) {
        for (const it of beachItems) {
          if (it.isStar) drawShellSprite(sCtx, it, false);
        }
      }

      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.bindTexture(gl.TEXTURE_2D, surfaceTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, surfaceCanvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }

    // ---- 2. Underwater Seabed Layer (Submerged Shells, Pebbles & Optional Juvenile Sea Turtle) ----
    uCtx.clearRect(0, 0, underCanvas.width, underCanvas.height);

    if (showShells >= 0.5) {
      for (const p of pebblesUnder) drawPebble(uCtx, p, true);
      for (const it of seabedItems) {
        if (!it.isStar) drawShellSprite(uCtx, it, true);
      }
    }
    if (showBeachDecor >= 0.5) {
      for (const it of seabedItems) {
        if (it.isStar) drawShellSprite(uCtx, it, true);
      }
    }

    if (showTurtles >= 0.5 && turtleReady && turtles.length) {
      for (const tu of turtles) {
        const stepDist = tu.speed * flow * dt;
        const sNow = sampleShore(tu.x, tu.y);
        const g = sampleGrad(tu.x, tu.y);
        const targetDepth = -165;
        const depthErr = clamp((targetDepth - sNow) / 75, -1, 1);
        const tangentX = -g.y * tu.dir;
        const tangentY =  g.x * tu.dir;
        const wander = Math.sin(simT * 0.36 + tu.phase) * 0.24;
        let dx = tangentX + g.x * (depthErr * 0.62 + wander);
        let dy = tangentY + g.y * (depthErr * 0.62 + wander);

        const pad = 80;
        if (tu.x < pad) dx += 1.2;
        else if (tu.x > viewW - pad) dx -= 1.2;
        if (tu.y < pad) dy += 1.2;
        else if (tu.y > viewH - pad) dy -= 1.2;

        const dLen = Math.hypot(dx, dy) || 1;
        dx /= dLen; dy /= dLen;
        tu.vx = lerp(tu.vx, dx, clamp(dt * 2.0, 0.02, 0.18));
        tu.vy = lerp(tu.vy, dy, clamp(dt * 2.0, 0.02, 0.18));
        const vLen = Math.hypot(tu.vx, tu.vy) || 1;
        tu.vx /= vLen; tu.vy /= vLen;

        const stroke = Math.sin(waveT * 1.75 + tu.phase);
        const glideBoost = 0.72 + 0.40 * Math.max(0, stroke);
        const nx = tu.x + tu.vx * stepDist * glideBoost;
        const ny = tu.y + tu.vy * stepDist * glideBoost;
        if (sampleShore(nx, ny) < -96) {
          tu.x = nx;
          tu.y = ny;
        } else {
          tu.dir *= -1;
        }

        const heading = Math.atan2(tu.vy, tu.vx) + Math.PI * 0.5;
        const px = tu.x * scale;
        const py = tu.y * scale;
        const sz = tu.size * scale;
        const sxStretch = 1.0 + stroke * 0.042;
        const syStretch = 1.0 - stroke * 0.030;

        // Soft seabed shadow offset along -LIGHT = (+0.60, +0.80) (closer to body at shallow 20cm water!)
        uCtx.save();
        uCtx.translate(px + sz * 0.16, py + sz * 0.21);
        uCtx.rotate(heading);
        uCtx.scale(sxStretch * 0.94, syStretch * 0.94);
        uCtx.fillStyle = 'rgba(12, 48, 62, 0.26)';
        uCtx.beginPath();
        uCtx.ellipse(0, 0, sz * 0.28, sz * 0.34, 0, 0, Math.PI * 2);
        uCtx.fill();
        uCtx.restore();

        uCtx.save();
        uCtx.translate(px, py);
        uCtx.rotate(heading);
        uCtx.scale(sxStretch, syStretch);
        uCtx.drawImage(turtleImg, 0, 0, 512, 512, -sz * 0.5, -sz * 0.5, sz, sz);
        uCtx.restore();
      }
    }

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.bindTexture(gl.TEXTURE_2D, underTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, underCanvas);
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
