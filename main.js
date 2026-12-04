import * as THREE from 'three';

/* LingoBite Car Arena - solo prototype.
   Framework-free on purpose: CarArena takes a canvas and exposes setInput(), so it can later be dropped
   into a React page in Play. Driving is arcade physics: a forward speed and a sideways speed per car, with
   sideways speed bleeding off quickly (grip). Handbrake lowers grip so the car drifts. */

const ARENA = 46;          // half-size of the driving area
const CAR_R = 1.35;        // collision radius of the car
const MAX_SPEED = 30;      // m/s forward (~108 km/h on the HUD)
const ACCEL = 26;
const BRAKE = 46;
const GRIP = 7.5;
const GRIP_HAND = 1.6;
const DRAG = 0.55;
const MAX_YAW = 2.35;

const params = new URLSearchParams(location.search);
const FORCE_LOW = params.get('q') === 'low';
const DEBUG = params.has('debug');

/* ---------- input ---------- */
const keys = { left: false, right: false, gas: false, brake: false, hand: false };
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hand' };
addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; e.preventDefault(); }
  if (e.code === 'KeyR') game.reset();
});
addEventListener('keyup', (e) => { if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = false; e.preventDefault(); } });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || params.has('touch');
if (isTouch) document.body.classList.add('touch');
const padState = new Map(); // pointerId -> key
document.querySelectorAll('.btn').forEach((btn) => {
  const k = btn.dataset.k;
  const down = (e) => { e.preventDefault(); btn.setPointerCapture?.(e.pointerId); padState.set(e.pointerId, k); keys[k] = true; btn.classList.add('on'); };
  const up = (e) => { if (padState.get(e.pointerId) === k) { padState.delete(e.pointerId); keys[k] = [...padState.values()].includes(k); btn.classList.toggle('on', keys[k]); } };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
});
document.getElementById('reset').addEventListener('click', () => game.reset());

/* ---------- textures ---------- */
function makeGroundTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  // asphalt base with a soft tile pattern
  const tiles = 8, t = S / tiles;
  for (let y = 0; y < tiles; y++) for (let x = 0; x < tiles; x++) {
    g.fillStyle = (x + y) % 2 ? '#5a6be0' : '#5062d6';
    g.fillRect(x * t, y * t, t, t);
  }
  // speckle
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
  // lane lines
  g.strokeStyle = '#ffd23f'; g.lineWidth = 10; g.setLineDash([46, 34]);
  g.beginPath(); g.arc(S / 2, S / 2, S * 0.30, 0, Math.PI * 2); g.stroke();
  g.setLineDash([]); g.strokeStyle = '#ffffff'; g.lineWidth = 8;
  g.strokeRect(S * 0.06, S * 0.06, S * 0.88, S * 0.88);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(S / 2, S * 0.06); g.lineTo(S / 2, S * 0.94); g.moveTo(S * 0.06, S / 2); g.lineTo(S * 0.94, S / 2); g.stroke();
  // centre medallion
  g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(S / 2, S / 2, 46, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#5b3fd6'; g.beginPath(); g.arc(S / 2, S / 2, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.font = '900 36px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('LB', S / 2, S / 2 + 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
}
function makeGrassTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#58b368'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(40,130,70,.35)' : 'rgba(150,230,120,.22)'; g.fillRect(Math.random() * S, Math.random() * S, 3, 3); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(24, 24); return tex;
}

/* ---------- game ---------- */
class CarArena {
  constructor(canvas) {
    this.canvas = canvas;
    this.low = FORCE_LOW;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !FORCE_LOW, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !FORCE_LOW;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9fd3ff');
    this.scene.fog = new THREE.Fog('#bfe4ff', 90, 220);
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.5, 400);
    this.state = { x: 0, z: 18, h: Math.PI, vx: 0, vz: 0, yaw: 0, steer: 0 };
    this.obstacles = [];
    this.dust = [];
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.clock = new THREE.Clock();
    this.frames = 0; this.slow = 0;
    this.buildWorld();
    this.buildCar();
    this.buildDust();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.reset(true);
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  buildWorld() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#dff1ff', '#6a8a5a', 0.95));
    const sun = this.sun = new THREE.DirectionalLight('#fff3d6', 2.1);
    sun.position.set(30, 50, 20);
    sun.castShadow = !FORCE_LOW;
    sun.shadow.mapSize.set(1536, 1536);
    const sc = sun.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 5; sc.far = 140;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    s.add(sun); s.add(sun.target);

    // outer grass
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: makeGrassTexture(), roughness: 1 }));
    grass.rotation.x = -Math.PI / 2; grass.position.y = -0.05; grass.receiveShadow = true; s.add(grass);

    // arena floor
    const size = (ARENA + 4) * 2;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 0.92 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);

    // barrier ring (alternating red / white blocks)
    const bw = 4, n = Math.round((ARENA * 2 + 8) / bw);
    const red = new THREE.MeshStandardMaterial({ color: '#ef476f', roughness: 0.6, flatShading: true });
    const wht = new THREE.MeshStandardMaterial({ color: '#f7f7fb', roughness: 0.6, flatShading: true });
    const geo = new THREE.BoxGeometry(bw, 1.5, 1.2);
    const barrier = (x, z, rotY, i) => { const m = new THREE.Mesh(geo, i % 2 ? red : wht); m.position.set(x, 0.75, z); m.rotation.y = rotY; m.castShadow = m.receiveShadow = true; s.add(m); };
    for (let i = 0; i < n; i++) {
      const p = -ARENA - 4 + bw / 2 + i * bw;
      barrier(p, -ARENA - 0.6, 0, i); barrier(p, ARENA + 0.6, 0, i);
      barrier(-ARENA - 0.6, p, Math.PI / 2, i); barrier(ARENA + 0.6, p, Math.PI / 2, i);
    }
    // corner towers
    const towerMat = new THREE.MeshStandardMaterial({ color: '#5b3fd6', roughness: 0.5, flatShading: true });
    const capMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.4, flatShading: true });
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.3, 7, 8), towerMat); t.position.set(cx * (ARENA + 3), 3.5, cz * (ARENA + 3));
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.6, 8), capMat); cap.position.set(0, 4.8, 0); t.add(cap);
      t.castShadow = true; s.add(t);
    }

    // trees and flags outside
    const trunk = new THREE.MeshStandardMaterial({ color: '#7a5230', flatShading: true });
    const leaves = [new THREE.MeshStandardMaterial({ color: '#2f9e5b', flatShading: true }), new THREE.MeshStandardMaterial({ color: '#46b86b', flatShading: true })];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2, r = ARENA + 12 + rnd() * 70;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x) < ARENA + 9 && Math.abs(z) < ARENA + 9) continue;
      const tr = new THREE.Group();
      const k = 0.8 + rnd() * 0.9;
      const tk = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * k, 0.5 * k, 2 * k, 6), trunk); tk.position.y = k; tr.add(tk);
      for (let j = 0; j < 3; j++) { const c = new THREE.Mesh(new THREE.ConeGeometry((2.3 - j * 0.55) * k, 2.4 * k, 7), leaves[j % 2]); c.position.y = (2.6 + j * 1.5) * k; c.castShadow = true; tr.add(c); }
      tr.position.set(x, 0, z); s.add(tr);
    }

    // obstacles: barrels, pillars, cones (all circular for cheap collision)
    const barrelMat = [new THREE.MeshStandardMaterial({ color: '#ff8c1a', roughness: 0.5, flatShading: true }), new THREE.MeshStandardMaterial({ color: '#00b4d8', roughness: 0.5, flatShading: true })];
    const bandMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, flatShading: true });
    const addBarrel = (x, z, i) => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.7, 10), barrelMat[i % 2]); b.position.y = 0.85; b.castShadow = b.receiveShadow = true; g.add(b);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.28, 10), bandMat); band.position.y = 0.85; g.add(band);
      g.position.set(x, 0, z); s.add(g); this.obstacles.push({ x, z, r: 1.05, mesh: g, wob: 0 });
    };
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#c9c3ff', roughness: 0.7, flatShading: true });
    const addPillar = (x, z) => {
      const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 3.2, 8), pillarMat); p.position.y = 1.6; p.castShadow = p.receiveShadow = true; g.add(p);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.35, 8), capMat); top.position.y = 3.35; g.add(top);
      g.position.set(x, 0, z); s.add(g); this.obstacles.push({ x, z, r: 2.4, mesh: g, fixed: true });
    };
    const coneMat = new THREE.MeshStandardMaterial({ color: '#ff5d2e', roughness: 0.55, flatShading: true });
    const addCone = (x, z) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 1.1), coneMat); base.position.y = 0.06; g.add(base);
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 8), coneMat); c.position.y = 0.72; c.castShadow = true; g.add(c);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.32, 0.14, 8), bandMat); st.position.y = 0.72; g.add(st);
      g.position.set(x, 0, z); s.add(g); this.obstacles.push({ x, z, r: 0.6, mesh: g, wob: 0, light: true });
    };
    [[-26, -22], [28, -26], [-30, 18], [32, 24]].forEach(([x, z]) => addPillar(x, z));
    addPillar(0, -6);
    [[-12, -30], [-6, -33], [4, -31], [12, -34], [22, -9], [25, 2], [-34, -4], [-20, 30], [14, 28], [0, 32]].forEach(([x, z], i) => addBarrel(x, z, i));
    for (let i = 0; i < 8; i++) addCone(-30 + i * 6, -14 + (i % 2 ? 2.2 : -2.2));
  }

  buildCar() {
    const car = this.car = new THREE.Group();
    const body = this.body = new THREE.Group(); car.add(body);
    const paint = new THREE.MeshStandardMaterial({ color: '#ff3d71', roughness: 0.35, metalness: 0.25, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: '#23233a', roughness: 0.6, flatShading: true });
    const glass = new THREE.MeshStandardMaterial({ color: '#7fd0ff', roughness: 0.1, metalness: 0.4, flatShading: true });
    const yellow = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.4, flatShading: true });
    const lamp = new THREE.MeshStandardMaterial({ color: '#fff7c4', emissive: '#fff2a0', emissiveIntensity: 1.4 });
    const tail = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1010', emissiveIntensity: 0.9 });
    const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    add(new THREE.BoxGeometry(1.9, 0.62, 3.6), paint, 0, 0.72, 0);                 // chassis
    add(new THREE.BoxGeometry(1.7, 0.34, 1.2), paint, 0, 1.0, 1.15);               // hood
    add(new THREE.BoxGeometry(1.6, 0.62, 1.55), glass, 0, 1.28, -0.2);             // cabin glass
    add(new THREE.BoxGeometry(1.5, 0.12, 1.4), paint, 0, 1.62, -0.2);              // roof
    add(new THREE.BoxGeometry(1.95, 0.16, 0.5), dark, 0, 0.52, 1.85);              // front bumper
    add(new THREE.BoxGeometry(1.95, 0.16, 0.5), dark, 0, 0.52, -1.85);             // rear bumper
    add(new THREE.BoxGeometry(0.5, 0.06, 3.5), yellow, 0, 1.05, 0.2);              // racing stripe
    add(new THREE.BoxGeometry(2.0, 0.1, 0.5), dark, 0, 1.45, -1.7);                // spoiler
    add(new THREE.BoxGeometry(0.1, 0.35, 0.1), dark, -0.7, 1.28, -1.7); add(new THREE.BoxGeometry(0.1, 0.35, 0.1), dark, 0.7, 1.28, -1.7);
    add(new THREE.BoxGeometry(0.35, 0.18, 0.1), lamp, -0.6, 0.78, 1.82); add(new THREE.BoxGeometry(0.35, 0.18, 0.1), lamp, 0.6, 0.78, 1.82);
    add(new THREE.BoxGeometry(0.4, 0.16, 0.1), tail, -0.6, 0.85, -1.82); add(new THREE.BoxGeometry(0.4, 0.16, 0.1), tail, 0.6, 0.85, -1.82);
    // wheels
    this.wheels = [];
    const wGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.4, 12); wGeo.rotateZ(Math.PI / 2);
    const rGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.42, 8); rGeo.rotateZ(Math.PI / 2);
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const pivot = new THREE.Group(); pivot.position.set(sx * 1.0, 0.46, sz * 1.15);
      const w = new THREE.Mesh(wGeo, dark); w.castShadow = true; pivot.add(w);
      pivot.add(new THREE.Mesh(rGeo, yellow));
      car.add(pivot); this.wheels.push({ pivot, w, front: sz > 0 });
    }
    this.scene.add(car);
  }

  buildDust() {
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; this.scene.add(m); this.dust.push({ m, life: 0, vx: 0, vz: 0 });
    }
    this.dustIdx = 0;
  }
  puff(x, z, vx, vz, strength) {
    const d = this.dust[this.dustIdx++ % this.dust.length];
    d.life = 1; d.vx = vx * 0.12 + (Math.random() - 0.5) * 1.2; d.vz = vz * 0.12 + (Math.random() - 0.5) * 1.2;
    d.m.position.set(x, 0.3, z); d.m.scale.setScalar(0.5 + strength * 0.6); d.m.visible = true;
  }

  reset(first) {
    Object.assign(this.state, { x: 0, z: 18, h: Math.PI, vx: 0, vz: 0, yaw: 0, steer: 0 });
    const st = this.state; const fx = Math.sin(st.h), fz = Math.cos(st.h);
    this.camPos.set(st.x - fx * 13, 15, st.z - fz * 13); this.camLook.set(st.x, 0, st.z);
    for (const o of this.obstacles) if (!o.fixed) { o.mesh.rotation.set(0, 0, 0); o.wob = 0; }
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    const pr = Math.min(devicePixelRatio || 1, this.low ? 1 : 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.portrait = h > w;
    this.camera.fov = this.portrait ? 62 : 52;
    this.camera.updateProjectionMatrix();
  }

  step(dt) {
    const st = this.state;
    const fx = Math.sin(st.h), fz = Math.cos(st.h);       // forward
    const rx = Math.cos(st.h), rz = -Math.sin(st.h);      // right
    let vf = st.vx * fx + st.vz * fz;
    let vl = st.vx * rx + st.vz * rz;

    // throttle / brake
    if (keys.gas) vf += (vf < 0 ? BRAKE : ACCEL * (1 - Math.max(0, vf) / (MAX_SPEED * 1.08))) * dt;
    else if (keys.brake) vf -= (vf > 0.5 ? BRAKE : ACCEL * 0.6) * dt;
    vf = Math.max(vf, -MAX_SPEED * 0.35);
    vf *= Math.exp(-(keys.gas ? DRAG * 0.6 : DRAG * 1.4) * dt);
    if (!keys.gas && !keys.brake && Math.abs(vf) < 0.4) vf = 0;

    // steering (smoothed), scaled by speed so a parked car does not spin on the spot
    const target = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    st.steer += (target - st.steer) * Math.min(1, dt * 9);
    const speedK = Math.min(1, Math.abs(vf) / 7) * (vf < 0 ? -1 : 1);
    const hb = keys.hand;
    const yawTarget = st.steer * MAX_YAW * speedK * (hb ? 1.35 : 1) * (1 - Math.min(0.35, Math.abs(vf) / MAX_SPEED * 0.3));
    st.yaw += (yawTarget - st.yaw) * Math.min(1, dt * 10);
    st.h += st.yaw * dt;

    // grip: sideways speed bleeds away, handbrake keeps it (drift)
    vl *= Math.exp(-(hb ? GRIP_HAND : GRIP) * dt);
    if (hb) vf *= Math.exp(-0.5 * dt);

    // recompose in the NEW heading (this is what makes the car slide through a turn)
    const nfx = Math.sin(st.h), nfz = Math.cos(st.h), nrx = Math.cos(st.h), nrz = -Math.sin(st.h);
    // carry the old world velocity partly so turns feel weighty
    const wx = vf * fx + vl * rx, wz = vf * fz + vl * rz;
    const keep = hb ? 0.92 : 0.55;
    st.vx = wx * keep + (vf * nfx + vl * nrx) * (1 - keep);
    st.vz = wz * keep + (vf * nfz + vl * nrz) * (1 - keep);
    st.x += st.vx * dt; st.z += st.vz * dt;

    // arena walls
    const lim = ARENA - CAR_R;
    let hit = 0;
    if (st.x > lim) { st.x = lim; if (st.vx > 0) { hit = Math.max(hit, st.vx); st.vx *= -0.35; st.vz *= 0.85; } }
    if (st.x < -lim) { st.x = -lim; if (st.vx < 0) { hit = Math.max(hit, -st.vx); st.vx *= -0.35; st.vz *= 0.85; } }
    if (st.z > lim) { st.z = lim; if (st.vz > 0) { hit = Math.max(hit, st.vz); st.vz *= -0.35; st.vx *= 0.85; } }
    if (st.z < -lim) { st.z = -lim; if (st.vz < 0) { hit = Math.max(hit, -st.vz); st.vz *= -0.35; st.vx *= 0.85; } }

    // obstacles
    for (const o of this.obstacles) {
      const dx = st.x - o.x, dz = st.z - o.z, rr = CAR_R + o.r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.001, nx = dx / d, nz = dz / d;
        const vn = st.vx * nx + st.vz * nz;
        st.x += nx * (rr - d); st.z += nz * (rr - d);
        if (vn < 0) {
          hit = Math.max(hit, -vn);
          const bounce = o.light ? 0.15 : 0.4;
          st.vx -= (1 + bounce) * vn * nx; st.vz -= (1 + bounce) * vn * nz;
          if (!o.fixed) { o.wob = Math.min(1, -vn / 14); o.dirx = -nx; o.dirz = -nz; }
          if (o.light) { st.vx *= 0.97; st.vz *= 0.97; }
        }
      }
    }
    this.hit = Math.max(this.hit * Math.exp(-dt * 6), hit);
    if (hit > 6) this.shake = Math.min(1, hit / 22);

    // wobble knocked obstacles (visual only)
    for (const o of this.obstacles) if (o.wob > 0.002) {
      o.wob *= Math.exp(-dt * 4.2);
      const a = Math.sin(performance.now() * 0.03) * o.wob * 0.45;
      o.mesh.rotation.x = (o.dirz || 0) * a; o.mesh.rotation.z = -(o.dirx || 0) * a;
    }

    // dust when drifting / hard braking
    const lat = Math.abs(vl), spd = Math.hypot(st.vx, st.vz);
    st.slip = lat;
    if ((lat > 3.2 || (keys.brake && vf > 8)) && spd > 6 && Math.random() < dt * 60 * 0.55) {
      const side = (Math.random() < 0.5 ? -1 : 1) * 0.95;
      this.puff(st.x - nfx * 1.2 + nrx * side, st.z - nfz * 1.2 + nrz * side, -st.vx, -st.vz, Math.min(1.4, lat / 6));
    }
    this.vf = vf;
  }

  update(dt) {
    const st = this.state;
    this.hit = this.hit || 0; this.shake = (this.shake || 0) * Math.exp(-dt * 7);
    const sub = 3; for (let i = 0; i < sub; i++) this.step(dt / sub);

    // car mesh
    this.car.position.set(st.x, 0, st.z);
    this.car.rotation.y = st.h;
    const fwdAcc = (keys.gas ? 1 : 0) - (keys.brake ? 1 : 0);
    this.body.rotation.x += ((-fwdAcc * 0.035 * Math.min(1, Math.abs(this.vf || 0) / 12 + 0.3)) - this.body.rotation.x) * Math.min(1, dt * 6);
    this.body.rotation.z += ((st.steer * Math.min(1, Math.abs(this.vf || 0) / 14) * 0.07 + (st.slip || 0) * 0.004 * Math.sign(st.steer || 0)) - this.body.rotation.z) * Math.min(1, dt * 6);
    this.body.position.y = Math.sin(performance.now() * 0.02) * 0.012 * Math.min(1, Math.abs(this.vf || 0) / 10);
    const spin = (this.vf || 0) * dt / 0.46;
    for (const w of this.wheels) { w.w.rotation.x += spin; if (w.front) w.pivot.rotation.y = st.steer * 0.5; }

    // dust
    for (const d of this.dust) if (d.life > 0) {
      d.life -= dt * 1.5; if (d.life <= 0) { d.m.visible = false; continue; }
      d.m.position.x += d.vx * dt; d.m.position.z += d.vz * dt; d.m.position.y += dt * 0.9;
      d.m.scale.multiplyScalar(1 + dt * 1.4); d.m.material.opacity = d.life * 0.5;
    }

    // tilted top-down follow camera: behind and well above, looking a little ahead of the car
    const fx = Math.sin(st.h), fz = Math.cos(st.h);
    const spdN = Math.min(1, Math.hypot(st.vx, st.vz) / MAX_SPEED);
    const back = (this.portrait ? 15 : 11) + spdN * 3.5, up = (this.portrait ? 25 : 19) + spdN * 3;
    const want = new THREE.Vector3(st.x - fx * back, up, st.z - fz * back);
    this.camPos.lerp(want, 1 - Math.exp(-dt * 4.2));
    const look = new THREE.Vector3(st.x + fx * (4.5 + spdN * 3), 0, st.z + fz * (4.5 + spdN * 3));
    this.camLook.lerp(look, 1 - Math.exp(-dt * 6));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.01) { this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.7; this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.5; }
    this.camera.lookAt(this.camLook);
    const fovBase = this.portrait ? 62 : 52; this.camera.fov = fovBase + spdN * 5; this.camera.updateProjectionMatrix();

    // keep the shadow box around the car
    this.sun.position.set(st.x + 30, 50, st.z + 20); this.sun.target.position.set(st.x, 0, st.z);

    document.getElementById('speed').firstChild.nodeValue = Math.round(Math.hypot(st.vx, st.vz) * 3.6);
  }

  loop() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    // adaptive quality: if the first seconds run slow, drop shadows and pixel ratio once
    this.frames++;
    if (!this.low && this.frames > 40 && this.frames < 220) {
      if (dt > 0.034) this.slow++;
      if (this.frames === 219 && this.slow > 70) this.degrade();
    }
    if (DEBUG) { if (dt > 0.0005) this._f = (this._f || 60) * 0.9 + (1 / dt) * 0.1; document.getElementById('fps').style.display = 'block'; document.getElementById('fps').textContent = Math.round(this._f) + ' fps' + (this.low ? ' (low)' : ''); }
    requestAnimationFrame(this.loop);
  }
  degrade() {
    this.low = true; this.renderer.shadowMap.enabled = false; this.sun.castShadow = false;
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }
}

const game = new CarArena(document.getElementById('view'));
window.__game = game; window.__keys = keys;

/* ?demo=1 : the car drives itself (used for screenshots and the preview clip) */
if (params.has('demo')) {
  const t0 = performance.now();
  setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    keys.gas = true; keys.brake = false;
    const s = Math.sin(t * 0.9) + 0.4 * Math.sin(t * 2.3);
    keys.left = s > 0.25; keys.right = s < -0.25;
    keys.hand = Math.sin(t * 0.9 + 1.2) > 0.78;
  }, 50);
}
