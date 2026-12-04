import { PLACEHOLDERS } from './placeholder-assets.js';

/* LingoBite Car Arena - 2.5D sprite prototype (solo).
   Fixed tilted top-down camera. The world is flat (x, z in metres). Floor art is drawn squashed vertically by K, cars and props
   are upright sprites picked/placed by ground position. Every image is optional: drop a real file into ./assets/ with the name
   below and it replaces the placeholder automatically. Sizes and angles are described in ASSETS below. */

const K = 0.75;               // vertical squash of the ground (camera tilt). Floor art is flat top-down; the game applies K.
const ARENA = 46;             // half-size of the arena in metres (floor art covers 92 x 92 m)
const ASSETS = {
  // 4 x 4 grid, row-major, frame 0 = car facing the camera (screen down), then counter-clockwise on screen every 22.5 degrees.
  car:    { src: 'assets/car.png',    grid: 4, frames: 16, ppm: 22, ax: 0.5, ay: 0.5, scale: 1 },
  // single images, object's ground-contact point at (ax, ay) of the image
  barrel_orange: { src: 'assets/barrel_orange.png', ppm: 22, ax: 0.5, ay: 0.5, scale: 1 },
  barrel_teal:   { src: 'assets/barrel_teal.png',   ppm: 22, ax: 0.5, ay: 0.5, scale: 1 },
  cone:   { src: 'assets/cone.png',   ppm: 22, ax: 0.5, ay: 0.5, scale: 1 },
  pillar: { src: 'assets/pillar.png', ppm: 22, ax: 0.5, ay: 0.5, scale: 1 },
  // flat top-down arena floor, square, covers the whole arena incl. its border (optional - a placeholder is drawn if missing)
  floor:  { src: 'assets/floor.png' }
};

const MAX_SPEED = 30, ACCEL = 26, BRAKE = 46, GRIP = 7.5, GRIP_HAND = 1.6, DRAG = 0.55, MAX_YAW = 2.35, CAR_R = 1.35;
const params = new URLSearchParams(location.search);
const keys = { left: false, right: false, gas: false, brake: false, hand: false };

/* ---------- input ---------- */
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hand' };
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
    this.st = { x: 0, z: 18, h: Math.PI, vx: 0, vz: 0, yaw: 0, steer: 0 };
    this.cam = { x: 0, z: 18 }; this.dust = []; this.shake = 0; this.t0 = performance.now();
    const O = (type, x, z, r, extra = {}) => ({ type, x, z, r, wob: 0, ...extra });
    this.obs = [];
    [[-26, -22], [28, -26], [-30, 18], [32, 24], [0, -6]].forEach(([x, z]) => this.obs.push(O('pillar', x, z, 2.4, { fixed: true })));
    [[-12, -30], [-6, -33], [4, -31], [12, -34], [22, -9], [25, 2], [-34, -4], [-20, 30], [14, 28], [0, 32]].forEach(([x, z], i) => this.obs.push(O(i % 2 ? 'barrel_teal' : 'barrel_orange', x, z, 1.05)));
    for (let i = 0; i < 8; i++) this.obs.push(O('cone', -30 + i * 6, -14 + (i % 2 ? 2.2 : -2.2), 0.6, { light: true }));
    this.resize(); addEventListener('resize', () => this.resize());
    this.last = performance.now(); this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }
  reset() { Object.assign(this.st, { x: 0, z: 18, h: Math.PI, vx: 0, vz: 0, yaw: 0, steer: 0 }); this.cam.x = 0; this.cam.z = 18; for (const o of this.obs) o.wob = 0; }
  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr); this.W = W; this.H = H; this.dpr = dpr;
    this.S = Math.max(9, Math.min(W / 30, H / 26));    // screen pixels per metre
    this.grassPat = this.g.createPattern(this.grass, 'repeat');
  }
  physics(dt) {
    const st = this.st, fx = Math.sin(st.h), fz = Math.cos(st.h), rx = Math.cos(st.h), rz = -Math.sin(st.h);
    let vf = st.vx * fx + st.vz * fz, vl = st.vx * rx + st.vz * rz;
    if (keys.gas) vf += (vf < 0 ? BRAKE : ACCEL * (1 - Math.max(0, vf) / (MAX_SPEED * 1.08))) * dt;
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
    const lim = ARENA - CAR_R; let hit = 0;
    if (st.x > lim) { st.x = lim; if (st.vx > 0) { hit = Math.max(hit, st.vx); st.vx *= -0.35; st.vz *= 0.85; } }
    if (st.x < -lim) { st.x = -lim; if (st.vx < 0) { hit = Math.max(hit, -st.vx); st.vx *= -0.35; st.vz *= 0.85; } }
    if (st.z > lim) { st.z = lim; if (st.vz > 0) { hit = Math.max(hit, st.vz); st.vz *= -0.35; st.vx *= 0.85; } }
    if (st.z < -lim) { st.z = -lim; if (st.vz < 0) { hit = Math.max(hit, -st.vz); st.vz *= -0.35; st.vx *= 0.85; } }
    for (const o of this.obs) {
      const dx = st.x - o.x, dz = st.z - o.z, rr = CAR_R + o.r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.001, nx = dx / d, nz = dz / d, vn = st.vx * nx + st.vz * nz;
        st.x += nx * (rr - d); st.z += nz * (rr - d);
        if (vn < 0) { hit = Math.max(hit, -vn); const b = o.light ? 0.15 : 0.4; st.vx -= (1 + b) * vn * nx; st.vz -= (1 + b) * vn * nz; if (!o.fixed) { o.wob = Math.min(1, -vn / 14); o.dx = -nx; o.dz = -nz; } if (o.light) { st.vx *= 0.97; st.vz *= 0.97; } }
      }
    }
    if (hit > 6) this.shake = Math.min(1, hit / 22);
    st.slip = Math.abs(vl); this.vf = vf;
    if ((Math.abs(vl) > 3.2 || (keys.brake && vf > 8)) && Math.hypot(st.vx, st.vz) > 6 && Math.random() < dt * 33) {
      const side = (Math.random() < 0.5 ? -1 : 1) * 0.95;
      this.dust.push({ x: st.x - nfx * 1.2 + nrx * side, z: st.z - nfz * 1.2 + nrz * side, y: 0.2, vx: -st.vx * 0.1 + (Math.random() - 0.5), vz: -st.vz * 0.1 + (Math.random() - 0.5), life: 1, r: 0.5 + Math.min(1.2, Math.abs(vl) / 7) * 0.5 });
      if (this.dust.length > 60) this.dust.shift();
    }
  }
  drawSprite(key, x, z, headingFrame, sx = 1, sy = 1) {
    const a = ASSETS[key], im = this.img[key]; if (!im) return;
    const S = this.S, px = this.px(x), py = this.py(z);
    let fw = im.width, fh = im.height, ox = 0, oy = 0;
    if (a.grid) { fw = im.width / a.grid; fh = im.height / Math.ceil(a.frames / a.grid); ox = (headingFrame % a.grid) * fw; oy = Math.floor(headingFrame / a.grid) * fh; }
    const k = (S / a.ppm) * (a.scale || 1), w = fw * k * sx, h = fh * k * sy;
    this.g.drawImage(im, ox, oy, fw, fh, px - w * a.ax, py - h * a.ay, w, h);
  }
  px(x) { return (x - this.cam.x) * this.S + this.W / 2; }
  py(z) { return (z - this.cam.z) * this.S * K + this.H / 2; }
  shadow(x, z, r, alpha = 0.28) { const g = this.g; g.fillStyle = `rgba(20,10,60,${alpha})`; g.beginPath(); g.ellipse(this.px(x) + r * this.S * 0.12, this.py(z) + r * this.S * K * 0.08, r * this.S, r * this.S * K, 0, 0, Math.PI * 2); g.fill(); }
  draw(dt) {
    const g = this.g, S = this.S, st = this.st, W = this.W, H = this.H;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // camera: follow with look-ahead along the direction of travel, smooth
    const spdN = Math.min(1, Math.hypot(st.vx, st.vz) / MAX_SPEED);
    const tx = st.x + Math.sin(st.h) * (1.5 + spdN * 4), tz = st.z + Math.cos(st.h) * (1.5 + spdN * 4);
    this.cam.x += (tx - this.cam.x) * (1 - Math.exp(-dt * 4)); this.cam.z += (tz - this.cam.z) * (1 - Math.exp(-dt * 4));
    this.shake *= Math.exp(-dt * 7);
    const shx = (Math.random() - 0.5) * this.shake * 10, shy = (Math.random() - 0.5) * this.shake * 8;
    g.save(); g.translate(shx, shy);
    // grass (tiled in screen space, moves with the camera so it never shows an edge)
    g.save(); g.translate(-(this.cam.x * S) % 256, -(this.cam.z * S * K) % 256); g.fillStyle = this.grassPat; g.fillRect(-256, -256, W + 512, H + 512); g.restore();
    // floor, squashed by K
    g.save(); g.translate(this.px(0), this.py(0)); g.scale(S * (2 * ARENA + 8) / this.floor.width, S * K * (2 * ARENA + 8) / this.floor.height);
    g.drawImage(this.floor, -this.floor.width / 2, -this.floor.height / 2); g.restore();
    // y-sorted sprites
    const list = this.obs.map((o) => ({ z: o.z, o })); list.push({ z: st.z, car: true }); list.sort((a, b) => a.z - b.z);
    for (const it of list) {
      if (it.car) {
        this.shadow(st.x, st.z, 1.9, 0.3);
        const N = ASSETS.car.frames, frame = ((Math.round(st.h / (Math.PI * 2) * N) % N) + N) % N;
        const bob = Math.sin(performance.now() * 0.02) * 0.004 * Math.min(1, Math.abs(this.vf || 0) / 10);
        this.drawSprite('car', st.x, st.z, frame, 1, 1 + bob);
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
    for (const d of this.dust) { g.fillStyle = `rgba(255,255,255,${d.life * 0.45})`; g.beginPath(); g.arc(this.px(d.x), this.py(d.z) - d.y * S * 0.66, d.r * S * 0.5, 0, Math.PI * 2); g.fill(); }
    g.restore();
    document.getElementById('speed').firstChild.nodeValue = Math.round(Math.hypot(st.vx, st.vz) * 3.6);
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
