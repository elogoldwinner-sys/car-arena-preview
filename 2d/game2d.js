import { PLACEHOLDERS } from './placeholder-assets.js';
import { FLOOR } from './floor-asset.js';

/* LingoBite Car Arena - 2.5D sprite prototype (solo).
   Fixed tilted top-down camera. The world is flat (x, z in metres). Floor art is drawn squashed vertically by K, cars and props
   are upright sprites picked/placed by ground position. Every image is optional: drop a real file into ./assets/ with the name
   below and it replaces the placeholder automatically. Sizes and angles are described in ASSETS below. */

const K = Math.min(1, Math.max(0.55, parseFloat(new URLSearchParams(location.search).get('tilt')) || 1)); // 1 = straight top-down. ?tilt=0.75 squashes the ground to preview a tilted look.

/* ---- arena floor art (user's 1024px image, cropped 930px square from (48,48)). Pixel -> metres. ---- */
const FLOOR_M = 80, MPP = FLOOR_M / 930, FC = 465;   // metres per cropped pixel, centre pixel
const W2 = (p) => (p - FC) * MPP;
const WALL = { cx: W2(512.5 - 48), cz: W2(512.5 - 48), hx: (900 - 125) / 2 * MPP, hz: (895 - 130) / 2 * MPP, r: 75 * MPP };
const cap = (x, y, x2, y2, r) => ({ x: W2(x - 48), z: W2(y - 48), x2: W2((x2 ?? x) - 48), z2: W2((y2 ?? y) - 48), r: r * MPP });
const COLS = [
  cap(395, 238, 395, 238, 38), cap(445, 262, 585, 235, 14),             // top-left cupcake + wedge
  cap(636, 155, 636, 155, 38), cap(632, 230, 632, 230, 38), cap(806, 217, 806, 217, 28),   // top-right group
  cap(791, 413, 791, 413, 38), cap(790, 512, 790, 512, 34), cap(787, 567, 787, 567, 30), cap(776, 430, 782, 560, 14), // right stack
  cap(237, 453, 237, 453, 33), cap(231, 511, 231, 511, 33), cap(232, 606, 232, 606, 38), cap(240, 470, 238, 590, 14), // left stack
  cap(385, 765, 385, 765, 38), cap(378, 815, 378, 815, 35), cap(380, 880, 380, 880, 38),            // bottom-left stack
  cap(435, 790, 585, 758, 14),                                                                    // bottom wedge
  cap(636, 788, 636, 788, 38), cap(641, 868, 641, 868, 36), cap(640, 810, 640, 860, 14)             // bottom-right stack
];
const PADS = [[304, 300, '#4cc9ff'], [720, 300, '#ff4de1'], [309, 714, '#ff4de1'], [716, 714, '#6dff4c'], [246, 774, '#fff04c'], [778, 774, '#4cffa0']].map(([x, y, c]) => ({ x: W2(x - 48), z: W2(y - 48), c, t: 0 }));
const START_Z = W2(690 - 48);
const ARENA = 46;             // half-size of the arena in metres (floor art covers 92 x 92 m)
const ASSETS = {
  // Player car: ONE straight top-down image, car pointing DOWN (headlights at the bottom). The game rotates it to the heading.
  car:    { src: 'assets/car_top.png', mode: 'rotate', ppm: 90, ax: 0.5, ay: 0.5, scale: 1 },
  // Props are optional images (top-down, ground centre at the image centre). Without a file they are drawn in code.
  barrel_orange: { src: 'assets/barrel_orange.png', ppm: 50, ax: 0.5, ay: 0.5 },
  barrel_teal:   { src: 'assets/barrel_teal.png',   ppm: 50, ax: 0.5, ay: 0.5 },
  cone:   { src: 'assets/cone.png',   ppm: 50, ax: 0.5, ay: 0.5 },
  pillar: { src: 'assets/pillar.png', ppm: 50, ax: 0.5, ay: 0.5 },
  // Flat top-down arena floor, square, covering the whole arena including its border. A placeholder is drawn if missing.
  floor:  { src: 'assets/floor.png' }
};

const MAX_SPEED = 30, ACCEL = 26, BRAKE = 46, GRIP = 7.5, GRIP_HAND = 1.6, DRAG = 0.55, MAX_YAW = 2.35, CAR_R = 1.35;
const params = new URLSearchParams(location.search);
const keys = { left: false, right: false, gas: false, brake: false, hand: false, boost: false };

/* ---------- input ---------- */
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hand', ShiftLeft: 'boost', ShiftRight: 'boost' };
addEventListener('keydown', (e) => { if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; e.preventDefault(); } if (e.code === 'KeyR') game.reset(); });
addEventListener('keyup', (e) => { if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = false; e.preventDefault(); } });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
if (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || params.has('touch')) document.body.classList.add('touch');
const padState = new Map();
document.querySelectorAll('.btn').forEach((btn) => {
  const k = btn.dataset.k;
  const down = (e) => { e.preventDefault(); btn.setPointerCapture?.(e.pointerId); padState.set(e.pointerId, k); keys[k] = true; btn.classList.add('on'); };
  const up = (e) => { if (padState.get(e.pointerId) === k) { padState.delete(e.pointerId); keys[k] = [...padState.values()].includes(k); btn.classList.toggle('on', keys[k]); } };
  btn.addEventListener('pointerdown', down); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
});
document.getElementById('reset').addEventListener('click', () => game.reset());

/* ---------- asset loading: real file first, embedded placeholder as fallback ---------- */
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function loadAll() {
  const out = {}, used = {};
  for (const [key, a] of Object.entries(ASSETS)) {
    if (key === 'floor') { out.floor = await loadImg(FLOOR); used.floor = 'user art'; continue; }
    try { out[key] = await loadImg(a.src + '?v=' + (params.get('v') || '1')); used[key] = 'file'; }
    catch { if (PLACEHOLDERS[key]) { out[key] = await loadImg(PLACEHOLDERS[key]); used[key] = 'placeholder'; } }
  }
  window.__assetsUsed = used;
  return out;
}

/* ---------- placeholder floor + grass (drawn in code) ---------- */
function makeFloor() {
  const S = 2048, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const t = S / 16;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#5a6be0' : '#5062d6'; g.fillRect(x * t, y * t, t, t); }
  for (let i = 0; i < 12000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * S, Math.random() * S, 3, 3); }
  g.strokeStyle = '#ffd23f'; g.lineWidth = 18; g.setLineDash([80, 60]); g.beginPath(); g.arc(S / 2, S / 2, S * 0.30, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 10; g.beginPath(); g.moveTo(S / 2, S * 0.05); g.lineTo(S / 2, S * 0.95); g.moveTo(S * 0.05, S / 2); g.lineTo(S * 0.95, S / 2); g.stroke();
  g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(S / 2, S / 2, 90, 0, Math.PI * 2); g.fill(); g.fillStyle = '#5b3fd6'; g.beginPath(); g.arc(S / 2, S / 2, 68, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.font = '900 70px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('LB', S / 2, S / 2 + 4);
  // painted border curb (red / white)
  const b = S * 0.035, n = 46;
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#ef476f' : '#f7f7fb'; const p = i * S / n, l = S / n + 1; g.fillRect(p, 0, l, b); g.fillRect(p, S - b, l, b); g.fillRect(0, p, b, l); g.fillRect(S - b, p, b, l); }
  return c;
}
function makeGrass() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#58b368'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(40,130,70,.35)' : 'rgba(150,230,120,.25)'; g.fillRect(Math.random() * S, Math.random() * S, 4, 4); }
  return c;
}

/* ---------- game ---------- */
class Game {
  constructor(canvas, img) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.img = img;
    this.floor = img.floor || makeFloor(); this.grass = makeGrass();
    this.grassPat = this.g.createPattern(this.grass, 'repeat');
    this.st = { x: 0, z: START_Z, h: Math.PI, vx: 0, vz: 0, yaw: 0, steer: 0 };
    this.cam = { x: 0, z: START_Z }; this.dust = []; this.sparks = []; this.skids = []; this.nitro = 1; this.boostK = 0; this.hitPt = null; this.shake = 0; this.t0 = performance.now();
    const O = (type, x, z, r, extra = {}) => ({ type, x, z, r, wob: 0, ...extra });
    this.obs = [];
    this.resize(); addEventListener('resize', () => this.resize());
    this.last = performance.now(); this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }
  reset() { Object.assign(this.st, { x: 0, z: START_Z, h: Math.PI, vx: 0, vz: 0, yaw: 0, steer: 0 }); this.cam.x = 0; this.cam.z = START_Z; for (const o of this.obs) o.wob = 0; }
  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr); this.W = W; this.H = H; this.dpr = dpr;
    this.S = Math.max(7, Math.min(W / 38, H / 28));    // screen pixels per metre
    if (params.has('overview')) this.S = Math.min(W, H) / (FLOOR_M * 1.02);
    this.grassPat = this.g.createPattern(this.grass, 'repeat');
  }
  physics(dt) {
    const st = this.st, fx = Math.sin(st.h), fz = Math.cos(st.h), rx = Math.cos(st.h), rz = -Math.sin(st.h);
    let vf = st.vx * fx + st.vz * fz, vl = st.vx * rx + st.vz * rz;
    const boosting = keys.boost && this.nitro > 0.02 && vf > -2; this.boostK += ((boosting ? 1 : 0) - this.boostK) * Math.min(1, dt * 8);
    this.nitro = Math.max(0, Math.min(1, this.nitro + (boosting ? -0.22 : 0.12) * dt));
    const accelK = 1 + this.boostK * 0.9, maxK = 1 + this.boostK * 0.35;
    if (keys.gas || boosting) vf += (vf < 0 ? BRAKE : ACCEL * accelK * (1 - Math.max(0, vf) / (MAX_SPEED * maxK * 1.08))) * dt;
    else if (keys.brake) vf -= (vf > 0.5 ? BRAKE : ACCEL * 0.6) * dt;
    vf = Math.max(vf, -MAX_SPEED * 0.35); vf *= Math.exp(-(keys.gas ? DRAG * 0.6 : DRAG * 1.4) * dt);
    if (!keys.gas && !keys.brake && Math.abs(vf) < 0.4) vf = 0;
    const target = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    st.steer += (target - st.steer) * Math.min(1, dt * 9);
    const speedK = Math.min(1, Math.abs(vf) / 7) * (vf < 0 ? -1 : 1), hb = keys.hand;
    const yawT = st.steer * MAX_YAW * speedK * (hb ? 1.35 : 1) * (1 - Math.min(0.35, Math.abs(vf) / MAX_SPEED * 0.3));
    st.yaw += (yawT - st.yaw) * Math.min(1, dt * 10); st.h += st.yaw * dt;
    vl *= Math.exp(-(hb ? GRIP_HAND : GRIP) * dt); if (hb) vf *= Math.exp(-0.5 * dt);
    const nfx = Math.sin(st.h), nfz = Math.cos(st.h), nrx = Math.cos(st.h), nrz = -Math.sin(st.h);
    const wx = vf * fx + vl * rx, wz = vf * fz + vl * rz, keep = hb ? 0.92 : 0.55;
    st.vx = wx * keep + (vf * nfx + vl * nrx) * (1 - keep); st.vz = wz * keep + (vf * nfz + vl * nrz) * (1 - keep);
    st.x += st.vx * dt; st.z += st.vz * dt;
    let hit = 0; this.hitPt = null;
    { // rounded-box walls from the floor art's inner bumper edge
      const px = st.x - WALL.cx, pz = st.z - WALL.cz, sx = px < 0 ? -1 : 1, sz = pz < 0 ? -1 : 1, qx = Math.abs(px) - (WALL.hx - WALL.r), qz = Math.abs(pz) - (WALL.hz - WALL.r);
      const mx = Math.max(qx, 0), mz = Math.max(qz, 0), len = Math.hypot(mx, mz), d = len + Math.min(Math.max(qx, qz), 0) - WALL.r;
      if (d > -CAR_R) {
        let nx, nz; if (qx > 0 && qz > 0) { nx = mx / len; nz = mz / len; } else if (qx > qz) { nx = 1; nz = 0; } else { nx = 0; nz = 1; }
        nx *= sx; nz *= sz; const push = d + CAR_R; st.x -= nx * push; st.z -= nz * push;
        const vn = st.vx * nx + st.vz * nz; // outward speed
        if (vn > 0) { hit = Math.max(hit, vn); this.hitPt = { x: st.x + nx * CAR_R, z: st.z + nz * CAR_R }; st.vx -= 1.35 * vn * nx; st.vz -= 1.35 * vn * nz; st.vx *= 0.93; st.vz *= 0.93; }
      }
    }
    for (const c of COLS) { // static colliders mapped from the baked obstacles (circles and capsules)
      const ex = c.x2 - c.x, ez = c.z2 - c.z, L2 = ex * ex + ez * ez, t = L2 ? Math.max(0, Math.min(1, ((st.x - c.x) * ex + (st.z - c.z) * ez) / L2)) : 0, ox = c.x + ex * t, oz = c.z + ez * t;
      const dx = st.x - ox, dz = st.z - oz, rr = CAR_R + c.r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.001, nx = dx / d, nz = dz / d, vn = st.vx * nx + st.vz * nz; st.x += nx * (rr - d); st.z += nz * (rr - d); if (vn < 0) { hit = Math.max(hit, -vn); this.hitPt = { x: ox - nx * c.r, z: oz - nz * c.r }; st.vx -= 1.4 * vn * nx; st.vz -= 1.4 * vn * nz; } }
    }
    for (const o of this.obs) {
      const dx = st.x - o.x, dz = st.z - o.z, rr = CAR_R + o.r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.001, nx = dx / d, nz = dz / d, vn = st.vx * nx + st.vz * nz;
        st.x += nx * (rr - d); st.z += nz * (rr - d);
        if (vn < 0) { hit = Math.max(hit, -vn); this.hitPt = { x: o.x + nx * o.r, z: o.z + nz * o.r }; const b = o.light ? 0.15 : 0.4; st.vx -= (1 + b) * vn * nx; st.vz -= (1 + b) * vn * nz; if (!o.fixed) { o.wob = Math.min(1, -vn / 14); o.dx = -nx; o.dz = -nz; } if (o.light) { st.vx *= 0.97; st.vz *= 0.97; } }
      }
    }
    if (hit > 6) { this.shake = Math.min(1, hit / 22); this.spark(this.hitPt || { x: st.x, z: st.z }, Math.min(1, hit / 18)); }
    st.slip = Math.abs(vl); this.vf = vf;
    if ((Math.abs(vl) > 3.0 || (keys.brake && vf > 10)) && Math.hypot(st.vx, st.vz) > 5) for (const sd of [-0.75, 0.75]) { this.skids.push({ x: st.x - nfx * 1.25 + nrx * sd, z: st.z - nfz * 1.25 + nrz * sd, a: 1 }); if (this.skids.length > 700) this.skids.shift(); }
    if ((Math.abs(vl) > 3.2 || (keys.brake && vf > 8)) && Math.hypot(st.vx, st.vz) > 6 && Math.random() < dt * 33) {
      const side = (Math.random() < 0.5 ? -1 : 1) * 0.95;
      this.dust.push({ x: st.x - nfx * 1.2 + nrx * side, z: st.z - nfz * 1.2 + nrz * side, y: 0.2, vx: -st.vx * 0.1 + (Math.random() - 0.5), vz: -st.vz * 0.1 + (Math.random() - 0.5), life: 1, r: 0.5 + Math.min(1.2, Math.abs(vl) / 7) * 0.5 });
      if (this.dust.length > 60) this.dust.shift();
    }
  }
  spark(p, k) { for (let i = 0; i < 6 + k * 10; i++) { const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9 * (0.5 + k); this.sparks.push({ x: p.x, z: p.z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, life: 1 }); } if (this.sparks.length > 90) this.sparks.splice(0, this.sparks.length - 90); }
  /* boost flame, drawn in the car's own (rotated) space; the car's rear is the top of the sprite */
  flame(S) {
    const g = this.g, k = this.boostK; if (k < 0.03) return;
    const t = performance.now() * 0.03, len = (1.6 + 1.6 * k + Math.sin(t) * 0.25 + Math.random() * 0.25) * S;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const sx of [-0.55, 0.55]) {
      const x = sx * S, y0 = -1.85 * S;
      for (const [w, l, c] of [[0.42, 1, 'rgba(255,90,20,.55)'], [0.28, 0.72, 'rgba(255,190,40,.8)'], [0.14, 0.45, 'rgba(255,255,230,.95)']]) {
        g.fillStyle = c; g.beginPath(); g.moveTo(x - w * S, y0); g.quadraticCurveTo(x, y0 - len * l * 1.15, x + w * S, y0); g.closePath(); g.fill();
      }
    }
    g.restore();
  }
  drawSprite(key, x, z, heading) {
    const a = ASSETS[key], im = this.img[key], g = this.g, S = this.S;
    g.save(); g.translate(this.px(x), this.py(z)); g.scale(1, K);
    if (im) {
      const k = (S / a.ppm) * (a.scale || 1), w = im.width * k, h = im.height * k;
      if (a.mode === 'rotate') g.rotate(-heading);   // heading grows counter-clockwise on screen, canvas rotation is clockwise
      if (key === 'car') this.flame(S);
      if (key === 'car') { g.shadowColor = 'rgba(255,255,255,.95)'; g.shadowBlur = 9; }
      g.drawImage(im, -w * a.ax, -h * a.ay, w, h);
    } else this.prop(key, S);
    g.restore();
  }
  /* top-down placeholder props drawn in code */
  prop(type, S) {
    const g = this.g;
    const ring = (r, fill, stroke, lw) => { g.beginPath(); g.arc(0, 0, r * S, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw * S; g.stroke(); } };
    if (type === 'pillar') { g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; g.lineTo(Math.cos(a) * 2.3 * S, Math.sin(a) * 2.3 * S); } g.closePath(); g.fillStyle = '#c9c3ff'; g.fill(); g.strokeStyle = '#ffd23f'; g.lineWidth = 0.4 * S; g.stroke(); ring(1.3, '#b5adf5', null); }
    else if (type === 'cone') { g.fillStyle = '#ff5d2e'; g.fillRect(-0.55 * S, -0.55 * S, 1.1 * S, 1.1 * S); ring(0.42, '#ff7a45'); ring(0.22, '#ffffff'); ring(0.12, '#ff5d2e'); }
    else { const c = type === 'barrel_teal' ? '#00b4d8' : '#ff8c1a'; ring(1.05, c, '#ffffff', 0.18); ring(0.62, null, 'rgba(255,255,255,.55)', 0.1); ring(0.2, 'rgba(255,255,255,.7)'); }
  }
  px(x) { return (x - this.cam.x) * this.S + this.W / 2; }
  py(z) { return (z - this.cam.z) * this.S * K + this.H / 2; }
  shadow(x, z, r, alpha = 0.28, ry = r, rot = 0) { const g = this.g; g.fillStyle = `rgba(20,10,60,${alpha})`; g.beginPath(); g.ellipse(this.px(x) + r * this.S * 0.12, this.py(z) + r * this.S * K * 0.08, r * this.S, ry * this.S * K, rot, 0, Math.PI * 2); g.fill(); }
  draw(dt) {
    const g = this.g, S = this.S, st = this.st, W = this.W, H = this.H;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // camera: follow with look-ahead along the direction of travel, smooth
    const spdN = Math.min(1, Math.hypot(st.vx, st.vz) / MAX_SPEED);
    const tx = st.x + Math.sin(st.h) * (1.5 + spdN * 4), tz = st.z + Math.cos(st.h) * (1.5 + spdN * 4);
    if (params.has('overview')) { this.cam.x = 0; this.cam.z = 0; } else this.cam.x += (tx - this.cam.x) * (1 - Math.exp(-dt * 4)); if (!params.has('overview')) this.cam.z += (tz - this.cam.z) * (1 - Math.exp(-dt * 4));
    this.shake *= Math.exp(-dt * 7);
    const shx = (Math.random() - 0.5) * this.shake * 10, shy = (Math.random() - 0.5) * this.shake * 8;
    g.save(); g.translate(shx, shy);
    // grass (tiled in screen space, moves with the camera so it never shows an edge)
    g.save(); g.translate(-(this.cam.x * S) % 256, -(this.cam.z * S * K) % 256); g.fillStyle = this.grassPat; g.fillRect(-256, -256, W + 512, H + 512); g.restore();
    // floor, squashed by K
    g.save(); g.translate(this.px(0), this.py(0)); g.scale(S * FLOOR_M / this.floor.width, S * K * FLOOR_M / this.floor.height);
    g.drawImage(this.floor, -this.floor.width / 2, -this.floor.height / 2); g.restore();
    // power-up pickups on the pads (placeholder visuals, collect + respawn only)
    { const tt = performance.now() / 1000; for (const p of PADS) {
      if (p.t > 0) { p.t -= dt; } else if (Math.hypot(st.x - p.x, st.z - p.z) < 2.6) { p.t = 4; for (let i = 0; i < 14; i++) { const an = Math.random() * 6.28, v = 3 + Math.random() * 6; this.sparks.push({ x: p.x, z: p.z, vx: Math.cos(an) * v, vz: Math.sin(an) * v, life: 1 }); } }
      if (p.t <= 0) { const bob = Math.sin(tt * 3 + p.x) * 0.18, rr = (1.35 + bob * 0.4) * S; g.save(); g.translate(this.px(p.x), this.py(p.z)); g.scale(1, K);
        g.shadowColor = p.c; g.shadowBlur = 16; g.fillStyle = p.c; g.beginPath(); g.arc(0, 0, rr, 0, 6.283); g.fill(); g.shadowBlur = 0;
        g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(-rr * 0.25, -rr * 0.28, rr * 0.42, 0, 6.283); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 0.16 * S; g.beginPath(); g.arc(0, 0, rr, 0, 6.283); g.stroke(); g.restore(); }
    } }
    if (params.has('colliders')) { g.strokeStyle = 'red'; g.lineWidth = 2; for (const c of COLS) { for (const [x, z] of [[c.x, c.z], [c.x2, c.z2]]) { g.beginPath(); g.ellipse(this.px(x), this.py(z), c.r * S, c.r * S * K, 0, 0, 6.283); g.stroke(); } g.beginPath(); g.moveTo(this.px(c.x), this.py(c.z)); g.lineTo(this.px(c.x2), this.py(c.z2)); g.stroke(); }
      g.strokeStyle = 'cyan'; g.strokeRect(this.px(WALL.cx - WALL.hx), this.py(WALL.cz - WALL.hz), 2 * WALL.hx * S, 2 * WALL.hz * S * K); }
    for (const s2 of this.skids) { s2.a -= dt * 0.06; }
    this.skids = this.skids.filter((s2) => s2.a > 0);
    g.fillStyle = 'rgba(15,15,50,1)';
    for (const s2 of this.skids) { g.globalAlpha = Math.min(0.4, s2.a * 0.4); g.beginPath(); g.ellipse(this.px(s2.x), this.py(s2.z), 0.17 * S, 0.17 * S * K, 0, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = 1;
    // y-sorted sprites
    const list = this.obs.map((o) => ({ z: o.z, o })); list.push({ z: st.z, car: true }); list.sort((a, b) => a.z - b.z);
    for (const it of list) {
      if (it.car) {
        this.shadow(st.x + 0.25, st.z + 0.25, 0.95, 0.28, 2.0, -st.h);
        this.drawSprite('car', st.x, st.z, st.h);
        // dust in front of the car's layer when behind it in depth is fine for a prototype
      } else {
        const o = it.o; if (o.wob > 0.002) o.wob *= Math.exp(-dt * 4.2);
        const sh = o.type === 'cone' ? 0.7 : o.type === 'pillar' ? 2.3 : 1.15; this.shadow(o.x, o.z, sh, 0.22);
        const w = Math.sin(performance.now() * 0.03) * o.wob * 0.18;
        g.save(); g.translate(this.px(o.x), this.py(o.z)); g.rotate((o.dx || 0) * w); g.translate(-this.px(o.x), -this.py(o.z));
        this.drawSprite(o.type, o.x, o.z, 0); g.restore();
      }
    }
    for (const d of this.dust) { d.life -= dt * 1.5; d.x += d.vx * dt; d.z += d.vz * dt; d.y += dt * 0.9; d.r *= 1 + dt * 1.2; }
    this.dust = this.dust.filter((d) => d.life > 0);
    for (const d of this.dust) { g.fillStyle = `rgba(235,238,255,${d.life * 0.38})`; g.beginPath(); g.arc(this.px(d.x), this.py(d.z) - d.y * S * 0.66, d.r * S * 0.5, 0, Math.PI * 2); g.fill(); }
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const p of this.sparks) { p.life -= dt * 2.4; p.x += p.vx * dt; p.z += p.vz * dt; p.vx *= 1 - dt * 2; p.vz *= 1 - dt * 2; }
    this.sparks = this.sparks.filter((p) => p.life > 0);
    for (const p of this.sparks) { g.strokeStyle = `rgba(255,${180 + 60 * p.life | 0},60,${p.life})`; g.lineWidth = Math.max(1.5, 0.12 * S * p.life); g.beginPath(); g.moveTo(this.px(p.x), this.py(p.z)); g.lineTo(this.px(p.x - p.vx * 0.04), this.py(p.z - p.vz * 0.04)); g.stroke(); }
    g.restore();
    g.restore();
    document.getElementById('speed').firstChild.nodeValue = Math.round(Math.hypot(st.vx, st.vz) * 3.6); const nb = document.getElementById('nitro'); if (nb) nb.style.width = (this.nitro * 100).toFixed(0) + '%';
  }
  loop(now) {
    const dt = Math.min(0.05, Math.max(0.0005, (now - this.last) / 1000)); this.last = now;
    for (let i = 0; i < 3; i++) this.physics(dt / 3);
    this.draw(dt);
    if (params.has('debug')) { this._f = (this._f || 60) * 0.9 + (1 / dt) * 0.1; const e = document.getElementById('fps'); e.style.display = 'block'; e.textContent = Math.round(this._f) + ' fps · ' + JSON.stringify(window.__assetsUsed); }
    requestAnimationFrame(this.loop);
  }
}

let game;
loadAll().then((img) => {
  game = new Game(document.getElementById('view'), img); window.__game = game; window.__keys = keys;
  if (params.has('demo')) {
    const t0 = performance.now();
    setInterval(() => { const t = (performance.now() - t0) / 1000; keys.gas = true; keys.brake = false; const s = Math.sin(t * 0.9) + 0.4 * Math.sin(t * 2.3); keys.left = s > 0.25; keys.right = s < -0.25; keys.hand = Math.sin(t * 0.9 + 1.2) > 0.78; }, 50);
  }
});
