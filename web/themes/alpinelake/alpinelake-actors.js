/**
 * Alpine Mirror Lake Actors Controller — Serene Lone Kayaker, Paddle Ripples & V-Wake
 * Renders onto a crisp 2D Canvas GPU texture (`actorsTexture`):
 *   1. Authentic peaceful miniature lone kayaker gliding calmly across the mirror lake (`v ~ 0.755`)
 *      with smooth 2-pose double-blade paddling rhythm (Cell 0 forward dip <-> Cell 1 alternate stroke).
 *   2. Real expanding perspective-foreshortened elliptical ripple rings spawned on each paddle dip
 *      plus a delicate translucent silver-white V-wake chevron trailing behind the stern!
 *   3. Vertically-mirrored rippled lake reflection of the kayaker + paddle directly below the hull.
 *   4. Warm glowing amber camp lantern mounted on the bow at Sunset & Night (paired with the
 *      shimmering golden reflection column in `alpinelake-shader.js`!).
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp  = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// 1024x1024 backlit telephoto silhouette atlas: Pose 0 (hullBot 0.6934), Pose 1 (hullBot 0.6797)
const KAYAK_POSES = [
  { sx: 0, sy: 0,   sw: 1024, sh: 512, hullBot: 0.6934 },
  { sx: 0, sy: 512, sw: 1024, sh: 512, hullBot: 0.6797 }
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

export function createAlpineLakeActorsController(gl, onReady) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d', { alpha: true });
  const actorsTexture = createDynamicTexture(gl);

  let kayakImg = null;
  let kayakReady = false;

  let viewW = 1280;
  let viewH = 720;
  let scale = 0.75;
  let lastSimT = 0;

  // Serene lone kayaker state (starts right in the iconic open lake reflection corridor!)
  const boat = {
    u: 0.61,          // normalized x (0..1)
    v: 0.772,         // normalized y (calmly below HORIZON_Y = 0.654!)
    dir: 1,           // +1 gliding rightward, -1 gliding leftward (gentle endless alpine patrol!)
    speed: 0.0105,    // slow, unhurried meditative telephoto pace (~95s across full lake!)
    strokePhase: 0.4,
    lastHalfCycle: 0,
    wakePoints: [],   // trailing stern V-wake ribbon points
    paddleRings: []   // expanding elliptical ripple rings from each paddle dip
  };

  // Expose live bow-lantern anchor in normalized screen UV for `alpinelake-shader.js`!
  const lanternAnchor = { x: 0.62, y: 0.772, glow: 0 };

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    kayakImg = img;
    kayakReady = true;
    onReady?.();
  };
  img.onerror = () => console.warn('[alpinelake] kayak sprite failed to load');
  img.src = 'assets/alpinelake-kayak.webp?v=al2';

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

  function drawKayakPose(poseIdx, cx, waterY, drawW, drawH, dir, alpha, bobY = 0, roll = 0) {
    if (!kayakReady || alpha <= 0.005) return;
    const pose = KAYAK_POSES[poseIdx];
    const hullOffset = (pose.hullBot - 0.5) * drawH;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(cx, waterY + bobY);
    ctx.scale(dir, 1.0);
    ctx.rotate(roll);
    ctx.drawImage(kayakImg, pose.sx, pose.sy, pose.sw, pose.sh, -drawW * 0.5, -drawH * 0.5 - hullOffset, drawW, drawH);
    ctx.restore();
  }

  // Realistic horizontally wave-broken mirrored kayak reflection sliced across lake ripples!
  function drawWaveBrokenReflection(poseIdx, cx, waterY, drawW, drawH, dir, baseAlpha, flowT, bobY = 0) {
    if (!kayakReady || baseAlpha <= 0.005) return;
    const pose = KAYAK_POSES[poseIdx];
    const slices = 9;
    const srcBottomY = pose.sy + Math.round(pose.sh * pose.hullBot);
    const srcTopY    = pose.sy + Math.round(pose.sh * 0.14);
    const srcSpan    = Math.max(8, srcBottomY - srcTopY);
    const reflTotalH = drawH * 0.44;
    const sliceDstH  = reflTotalH / slices;

    ctx.save();
    for (let s = 0; s < slices; s++) {
      const f0 = s / slices;
      const f1 = (s + 1) / slices;
      // Slice downward from keel (f=0) toward top of paddler/paddle (f=1)
      const syTop = srcBottomY - f1 * srcSpan;
      const shSrc = (f1 - f0) * srcSpan;
      const dyTop = waterY + 1.0 * scale - bobY * 0.35 + f0 * reflTotalH;
      const rippleShiftX = Math.sin(flowT * 3.1 + s * 1.48) * (0.9 + f0 * 2.8) * scale;
      const sliceAlpha = baseAlpha * (1.0 - f0 * 0.78) * (0.78 + 0.22 * Math.cos(flowT * 2.6 + s * 2.1));

      ctx.save();
      ctx.globalAlpha = clamp(sliceAlpha, 0, 1);
      ctx.translate(cx + rippleShiftX, dyTop + sliceDstH * 0.5);
      ctx.scale(dir, -1.0);
      ctx.drawImage(
        kayakImg,
        pose.sx, syTop, pose.sw, Math.max(1, shSrc),
        -drawW * 0.5, -sliceDstH * 0.55, drawW, sliceDstH * 1.15
      );
      ctx.restore();
    }
    ctx.restore();
  }

  function updateAndRender(simT, flowT, opts = {}) {
    const showKayak = opts.showKayak ?? 1;
    const flow      = Math.max(0, opts.flow ?? 1.0);
    const sunset    = clamp(opts.sunset ?? 0, 0, 1);
    const night     = clamp(opts.night ?? 0, 0, 1);

    const dt = clamp(simT - lastSimT, 0, 0.06);
    lastSimT = simT;
    const fDt = dt * flow;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (showKayak < 0.5 || !kayakReady) {
      lanternAnchor.glow = 0;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.bindTexture(gl.TEXTURE_2D, actorsTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      return;
    }

    const cw = canvas.width;
    const ch = canvas.height;

    // Gentle kayak glide across the lake with graceful far-edge turnarounds (keeps kayaker peacefully on screen!)
    boat.strokePhase += fDt * 1.18; // calm ~2.65s per full left-right double-blade stroke cycle
    const strokeSurge = 0.82 + 0.34 * Math.pow(Math.abs(Math.cos(boat.strokePhase)), 1.5);
    boat.u += boat.dir * boat.speed * strokeSurge * fDt;

    if (boat.u > 0.84) {
      boat.u = 0.84;
      boat.dir = -1;
      boat.wakePoints.length = 0;
    } else if (boat.u < 0.16) {
      boat.u = 0.16;
      boat.dir = 1;
      boat.wakePoints.length = 0;
    }

    // Authentic miniature telephoto alpine scale (~5.4% of viewport width — matches real DSLR proportions!)
    const drawW = clamp(cw * 0.054, 44, 100);
    const drawH = drawW * 0.5;
    const cx = boat.u * cw;
    const waterY = (boat.v + Math.sin(flowT * 0.35) * 0.0035) * ch;
    const bobY = Math.sin(flowT * 1.65) * 0.65 * scale;
    const roll = Math.sin(boat.strokePhase) * 0.015 * boat.dir;

    // Spawn expanding elliptical paddle-dip ripple ring each half-stroke!
    const halfCycle = Math.floor(boat.strokePhase / Math.PI);
    if (halfCycle !== boat.lastHalfCycle && fDt > 0.0005) {
      boat.lastHalfCycle = halfCycle;
      const isFrontDip = (halfCycle % 2) === 0;
      const dipOffX = (isFrontDip ? 0.16 : -0.15) * drawW * boat.dir;
      boat.paddleRings.push({
        x: cx + dipOffX,
        y: waterY + 1.5 * scale,
        age: 0,
        life: 2.8
      });
    }

    // Record smooth trailing stern V-wake trail
    if (fDt > 0.001) {
      const sternX = cx - boat.dir * drawW * 0.36;
      const lastPt = boat.wakePoints[boat.wakePoints.length - 1];
      if (!lastPt || Math.hypot(sternX - lastPt.x, waterY - lastPt.y) > 2.4 * scale) {
        boat.wakePoints.push({ x: sternX, y: waterY + 1.0 * scale, age: 0, dir: boat.dir });
        if (boat.wakePoints.length > 48) boat.wakePoints.shift();
      }
    }

    // ---- 1. Draw Expanding Silky V-Wake Chevrons behind Stern ----
    for (let i = boat.wakePoints.length - 1; i >= 0; i--) {
      boat.wakePoints[i].age += fDt;
      if (boat.wakePoints[i].age > 5.8) boat.wakePoints.splice(i, 1);
    }

    if (boat.wakePoints.length >= 2) {
      const wakeTint = night > 0.5
        ? '165, 206, 238'
        : (sunset > 0.4 ? '248, 204, 168' : '226, 240, 250');

      for (const side of [-1, 1]) {
        for (let i = 1; i < boat.wakePoints.length; i++) {
          const p0 = boat.wakePoints[i - 1];
          const p1 = boat.wakePoints[i];
          const lf = 1.0 - p1.age / 5.8;
          if (lf <= 0.01) continue;
          // Perspective-foreshortened subtle Kelvin V-wake sheen
          const spread0 = (1.2 + p0.age * 3.8) * scale * side;
          const spread1 = (1.2 + p1.age * 3.8) * scale * side;
          const a = lf * lf * (side > 0 ? 0.24 : 0.15);
          ctx.strokeStyle = `rgba(${wakeTint}, ${a.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.7, (1.1 + (1 - lf) * 1.4) * scale);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y + spread0 * 0.36);
          ctx.lineTo(p1.x, p1.y + spread1 * 0.36);
          ctx.stroke();
        }
      }
    }

    // ---- 2. Draw Expanding Elliptical Paddle-Dip Ripples ----
    const ringTint = night > 0.5 ? '160, 208, 242' : (sunset > 0.4 ? '252, 208, 168' : '232, 244, 252');
    for (let i = boat.paddleRings.length - 1; i >= 0; i--) {
      const r = boat.paddleRings[i];
      r.age += fDt;
      if (r.age >= r.life) {
        boat.paddleRings.splice(i, 1);
        continue;
      }
      const p = r.age / r.life;
      const lf = 1.0 - p;
      const rx = (4.2 + p * 22.0) * scale;
      const ry = rx * 0.19; // tight telephoto horizontal water ellipse!
      ctx.strokeStyle = `rgba(${ringTint}, ${(lf * lf * 0.34).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.7, 1.15 * scale * lf);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ---- 3. Draw Wave-Broken Mirrored Lake Reflection + Crisp Backlit Kayaker (2-Pose Blend) ----
    const strokeOsc = 0.5 + 0.5 * Math.sin(boat.strokePhase);
    const blend = sstep(0.32, 0.68, strokeOsc);

    // Horizontally wave-sliced dark silhouette reflection directly below hull
    const reflAlpha = mixNum(0.46, 0.30, night);
    if (blend < 0.99) {
      drawWaveBrokenReflection(0, cx, waterY, drawW, drawH, boat.dir, reflAlpha * (1.0 - blend), flowT, bobY);
    }
    if (blend > 0.01) {
      drawWaveBrokenReflection(1, cx, waterY, drawW, drawH, boat.dir, reflAlpha * blend, flowT, bobY);
    }

    // Subtle dark waterline contact crease directly beneath keel
    ctx.fillStyle = 'rgba(10, 22, 36, 0.48)';
    ctx.beginPath();
    ctx.ellipse(cx, waterY + 0.6 * scale, drawW * 0.40, 1.4 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main backlit kayaker silhouette (smooth 2-pose double-blade stroke)
    if (blend < 0.99) {
      drawKayakPose(0, cx, waterY, drawW, drawH, boat.dir, 1.0 - blend, bobY, roll);
    }
    if (blend > 0.01) {
      drawKayakPose(1, cx, waterY, drawW, drawH, boat.dir, blend, bobY, roll);
    }

    // ---- 4. Warm Amber Bow Lantern at Sunset & Night (Pure When Marnie Was There Magic!) ----
    const lanternGlow = clamp(sunset * 0.65 + night * 1.0, 0, 1);
    const bowX = cx + boat.dir * drawW * 0.34;
    const bowY = waterY - drawH * 0.14 + bobY;
    lanternAnchor.x = bowX / cw;
    lanternAnchor.y = (waterY + 1.5 * scale) / ch;
    lanternAnchor.glow = lanternGlow;

    if (lanternGlow > 0.03) {
      const flick = 0.90 + 0.10 * Math.sin(simT * 6.5) * Math.cos(simT * 4.1);
      const glowR = 16.0 * scale * (0.75 + 0.25 * lanternGlow);
      const lGrad = ctx.createRadialGradient(bowX, bowY, 0.5, bowX, bowY, glowR);
      lGrad.addColorStop(0.0, `rgba(255, 244, 198, ${(0.95 * lanternGlow * flick).toFixed(3)})`);
      lGrad.addColorStop(0.28, `rgba(255, 194, 88, ${(0.62 * lanternGlow * flick).toFixed(3)})`);
      lGrad.addColorStop(1.0, 'rgba(255, 152, 48, 0)');
      ctx.fillStyle = lGrad;
      ctx.beginPath();
      ctx.arc(bowX, bowY, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Tiny crisp bright ivory lantern flame dot
      ctx.fillStyle = `rgba(255, 250, 224, ${(0.98 * lanternGlow).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bowX, bowY, Math.max(1.2, 2.0 * scale), 0, Math.PI * 2);
      ctx.fill();
    }

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.bindTexture(gl.TEXTURE_2D, actorsTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  return {
    actorsTexture,
    lanternAnchor,
    resize,
    updateAndRender
  };
}

function mixNum(a, b, t) {
  return a + (b - a) * t;
}
