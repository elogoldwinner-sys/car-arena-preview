/* cars-mp: online 1v1 for Car Arena. Same room logic as Critter Clash / Treasure Hunt:
   a Supabase Realtime channel per 5-letter room code; Presence = who is here, Broadcast = messages.
   Sync model (chosen for instant bump feel): each device simulates its own car with zero input delay
   and broadcasts it 20x/s; the other car is drawn from those snapshots (~110 ms interpolation).
   Hits, bumps and traps are detected locally on both screens (instant on both), each player owns
   their hp/points and shares them in the state packets. The host owns the clock, the start, the end. */
const MPP_ = new URLSearchParams(location.search);
const MP_WANTED = MPP_.get('mp') === '1' || MPP_.has('room');
const SB_URL = 'https://xjqdwehwdkscticckjwo.supabase.co';
const SB_KEY = 'sb_publishable_SN4K06oq7xljgC3-UOPgRA_ZWzwS7Lw';

window.MPDBG = { sent: 0, recv: 0, err: null };
setTimeout(() => { try { window.MP = MP; } catch (e) {} }, 0);
const MP = {
  on: false, started: false, over: false, isHost: false,
  id: 'p' + Math.random().toString(36).slice(2, 10),
  name: '', color: 0, code: '', net: null, players: [],
  buf: [], lastSend: 0, lastClk: 0, timeLeft: null, t0: 0, slot: 0, otherName: 'Rival'
};

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');

class MpNet {
  constructor(code, me) { this.code = code; this.me = me; this.msgCbs = new Set(); this.plCbs = new Set(); this.ch = null; }
  connect() {
    return new Promise((resolve, reject) => {
      const sbc = window.supabase.createClient(SB_URL, SB_KEY); window.MPDBG.sbState = () => sbc.realtime.connectionState();
      const ch = sbc.channel('cars:' + this.code, { config: { broadcast: { self: false }, presence: { key: this.me.id } } });
      this.sbc = ch;
      ch.on('broadcast', { event: 'm' }, ({ payload }) => { window.MPDBG.recv++; this.msgCbs.forEach((cb) => cb(payload)); });
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState(); const list = [];
        for (const metas of Object.values(st)) { const l = metas[metas.length - 1]; if (l && l.id) list.push(l); }
        list.sort((a, b) => a.joinedAt - b.joinedAt); this.players = list; (window.MPDBG.plog = window.MPDBG.plog || []).push(list.map((p) => p.id).join(',')); this.plCbs.forEach((cb) => cb(list));
      });
      let done = false;
      const fail = () => { if (!done) { done = true; reject(new Error('Could not reach the room. Check the code and your connection.')); } };
      const t = setTimeout(fail, 20000);
      ch.subscribe((s) => { (window.MPDBG.sub = window.MPDBG.sub || []).push(s);
        if (s === 'SUBSCRIBED') ch.track(this.me).then(() => { if (done) return; done = true; clearTimeout(t); this.ch = ch; resolve(); });
        else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { clearTimeout(t); fail(); }
      });
    });
  }
  send(m) { if (this.ch) { window.MPDBG.sent++; this.ch.send({ type: 'broadcast', event: 'm', payload: m }).then((r) => { if (r !== 'ok' && r !== 'success') window.MPDBG.err = String(r); }).catch((e) => { window.MPDBG.err = String(e); }); } }
  onMessage(cb) { this.msgCbs.add(cb); }
  onPlayers(cb) { this.plCbs.add(cb); }
  update(patch) { this.me = { ...this.me, ...patch }; if (this.ch) this.ch.track(this.me); }
  leave() { if (this.ch) { this.ch.unsubscribe(); this.ch = null; } }
}

/* ---------- injected styles ---------- */
const css = document.createElement('style');
css.textContent = `
body.mp #reset, body.mp #opts, body.mp #hint { display: none !important; }
#startbox input.mpin { width: 200px; max-width: 80%; font: 800 17px system-ui, sans-serif; text-align: center; padding: 10px 12px; border-radius: 12px; border: 2px solid #cfc9ee; margin-bottom: 12px; text-transform: uppercase; letter-spacing: 2px; color: #2a1f78; box-sizing: border-box; }
#startbox input.mpin.name { text-transform: none; letter-spacing: 0; }
#startbox .mprow { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-bottom: 6px; }
#startbox .mpbtn, #roombox .mpbtn { background: #4a2fc4; color: #fff; border: 0; border-radius: 14px; font: 800 16px system-ui, sans-serif; padding: 12px 18px; min-height: 48px; }
#startbox .mpbtn.alt { background: #eee9ff; color: #4a2fc4; }
#roomcard { display: none; position: fixed; inset: 0; z-index: 32; align-items: center; justify-content: center; background: rgba(20,10,60,.55); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
#roombox { background: #fff; border-radius: 22px; padding: 20px 24px; text-align: center; font-family: system-ui, sans-serif; box-shadow: 0 10px 40px rgba(0,0,0,.4); max-width: 92%; min-width: 280px; }
#roomcode { font: 900 44px system-ui, sans-serif; letter-spacing: 10px; color: #4a2fc4; margin: 6px 0 2px; }
#roomsub { color: #6a6a8a; font-size: 13px; margin-bottom: 12px; }
#roster { margin: 10px 0 14px; } .pl { display: flex; gap: 10px; align-items: center; justify-content: center; padding: 6px 10px; font: 700 15px system-ui, sans-serif; color: #1d1650; }
#roommap { display: flex; gap: 8px; justify-content: center; margin-bottom: 14px; }
#roommsg { min-height: 20px; font: 700 14px system-ui, sans-serif; color: #e45b5b; margin-bottom: 8px; }
#mpready.on { background: #1d9e5f !important; }
.rdy { font: 800 11px system-ui, sans-serif; padding: 2px 8px; border-radius: 999px; background: #eee; color: #888; }
.rdy.on { background: #d9f5e7; color: #1d9e5f; }
#roomcolors { display: flex; gap: 8px; justify-content: center; margin: 2px 0 12px; }
#roomcolors .cdot2 { width: 28px; height: 28px; border-radius: 50%; border: 3px solid transparent; cursor: pointer; padding: 0; }
#roomcolors .cdot2.on { border-color: #2a1f78; }
#roomcolors .cdot2.taken { opacity: .25; cursor: not-allowed; }
#colorttl { font: 700 12px system-ui, sans-serif; color: #6a6a8a; margin-bottom: 6px; }
#mpcount { display: none; position: fixed; inset: 0; z-index: 40; align-items: center; justify-content: center; pointer-events: none; color: #fff; font: 900 110px system-ui, sans-serif; text-shadow: 0 6px 30px rgba(0,0,0,.5); }
#mplink { font: 600 12px system-ui, sans-serif; color: #4a2fc4; word-break: break-all; margin-bottom: 10px; cursor: pointer; text-decoration: underline; }
`;
document.head.appendChild(css);

/* ---------- lobby UI ---------- */
function el(tag, id, html) { const e = document.createElement(tag); if (id) e.id = id; if (html != null) e.innerHTML = html; return e; }
function buildLobby(ca) {
  const box = document.getElementById('startbox');
  const name = el('input', 'mpname', ''); name.className = 'mpin name'; name.placeholder = 'Your name'; name.maxLength = 20;
  try { name.value = localStorage.getItem('ca-name') || ''; } catch (e) {}
  name.oninput = () => { try { localStorage.setItem('ca-name', name.value); } catch (e) {} };
  box.insertBefore(name, document.getElementById('starttl').nextSibling);
  const row = el('div', null, ''); row.className = 'mprow';
  const solo = document.getElementById('startbtn'); solo.textContent = 'Play solo';
  const host = el('button', 'mphost', 'Host online'); host.className = 'mpbtn';
  const code = el('input', 'mpcode', ''); code.className = 'mpin'; code.placeholder = 'CODE'; code.maxLength = 5; code.style.width = '110px'; code.style.marginBottom = '0';
  const join = el('button', 'mpjoin', 'Join'); join.className = 'mpbtn alt';
  const err = el('div', 'mperr', ''); err.style.cssText = 'min-height:18px;font:700 13px system-ui;color:#e45b5b;margin-bottom:6px';
  row.append(host, code, join);
  solo.parentNode.insertBefore(row, solo); solo.parentNode.insertBefore(err, solo);
  document.getElementById('mapttl').style.display = 'none'; document.getElementById('mapdots').style.display = 'none';

  const rc = el('div', 'roomcard'); const rb = el('div', 'roombox');
  rb.innerHTML = '<div id="starttl">Online room</div><div id="roomcode"></div><div id="mplink"></div><div id="roomsub"></div><div id="roster"></div><div id="colorttl">Car color - first come, first served</div><div id="roomcolors"></div><div id="roommap"></div><div id="roommsg"></div>';
  const go = el('button', 'roomgo', 'Start match'); go.className = 'mpbtn'; go.style.display = 'none';
  const rdy = el('button', 'mpready', "I'm READY"); rdy.className = 'mpbtn alt';
  const leave = el('button', 'roomleave', 'Leave'); leave.className = 'mpbtn alt'; leave.style.marginLeft = '8px';
  rb.append(rdy, go, leave); rc.append(rb); document.body.appendChild(rc);
  const cnt = el('div', 'mpcount'); document.body.appendChild(cnt);
  return { name, host, code, join, err, rc, go, leave, cnt, rdy };
}

/* ---------- lobby roster broadcast (host) ---------- */
function sendLobbyRoster() {
  if (!MP.net || !MP.isHost) return;
  // one distinct color per player: first entry (the host) keeps its pick, later ones get the next free color
  const n = (typeof ca !== 'undefined' && ca && ca.PALETTE) ? ca.PALETTE.length : 6;
  const seen = new Set();
  for (const p of MP.players) {
    let c = (p.color == null ? 0 : p.color) % n;
    while (seen.has(c)) c = (c + 1) % n;
    seen.add(c); p.color = c;
  }
  if (MP.net) MP.net.players = MP.players;
  MP.net.send({ t: 'lobby', map: (typeof ca !== 'undefined' && ca ? ca.mapId() : undefined), roster: MP.players.map((p) => ({ id: p.id, name: p.name, color: p.color, host: !!p.host, ready: !!p.ready })) });
}

/* ---------- game-message handling ---------- */
function wireNet(ca, ui) {
  const g = ca.getGame(), net = MP.net;
  net.onPlayers((list) => {
    if (MP.isHost || MP.started) {
      MP.players = list;
      if (MP.net) MP.net.players = list;
      const meIn = list.some((p) => p.id === MP.id);
      if (!meIn) return;
      if (list.length > 2 && !MP.started) { ui.rc.style.display = 'none'; net.leave(); alert('Room is full.'); location.reload(); return; }
      if (!MP.started) renderLobby(ca, ui);
      if (MP.started && list.length < 2 && !MP.over) { g.toast(MP.otherName + ' left', 2000); setTimeout(() => { if (!MP.over) endMatch(ca, true); }, 2500); }
    }
  });
  net.onMessage((m) => {
    const b = g.bots[0];
    if (m.t === 'hello' && MP.isHost && !MP.started) {
      if (m.me && m.me.id && !MP.players.some((p) => p.id === m.me.id)) { MP.players.push(m.me); if (MP.net) MP.net.players = MP.players; renderLobby(ca, ui); }
      sendLobbyRoster();
    }
    else if (m.t === 'lobby' && !MP.isHost) {
      g.setMap(m.map);
      if (m.roster && m.roster.length) {
        const meEntry = { id: MP.id, name: MP.name, color: MP.color, host: false, ready: (MP.players.find((p) => p.id === MP.id) || {}).ready };
        MP.players = m.roster.some((r) => r.id === MP.id) ? m.roster.slice() : m.roster.concat([meEntry]);
        if (MP.net) MP.net.players = MP.players;
        const me2 = MP.players.find((r) => r.id === MP.id);
        if (me2 && me2.color != null && me2.color !== MP.color) MP.color = me2.color;
      }
      renderLobby(ca, ui);
    }
    else if (m.t === 'map' && !MP.isHost) { g.setMap(m.map); renderLobby(ca, ui); }
    else if (m.t === 'ready' && MP.isHost && !MP.started) {
      const p = MP.players.find((x) => x.id === m.id);
      if (p) { p.ready = !!m.ready; if (MP.net) MP.net.players = MP.players; renderLobby(ca, ui); sendLobbyRoster(); }
    }
    else if (m.t === 'color' && MP.isHost && !MP.started) {
      const p = MP.players.find((x) => x.id === m.id);
      if (p) { p.color = m.color | 0; renderLobby(ca, ui); sendLobbyRoster(); }
    }
    else if (m.t === 'start') beginMatch(ca, ui, m);
    else if (m.t === 'st' && MP.started) {
      MP.buf.push({ rt: performance.now(), ...m }); if (MP.buf.length > 30) MP.buf.shift();
      if (b) {
        b.hp = m.hp; b.pts = m.pts; if (m.dmg != null) b.dmg = m.dmg; if (m.right != null) b.right = m.right; if (m.asked != null) b.asked = m.asked;
        b.inv = (m.fl & 3) ? 1 : Math.min(b.inv, 0.01);
        b.quizTag = !!(m.fl & 2);
        if ((m.fl & 4) && !b.out) { b.out = true; b.rT = 1e9; b.hp = 0; }
        if (!(m.fl & 4) && b.out) { b.out = false; b.hp = ca.HP_MAX; }
        b.freeze = (m.fl & 8) ? 0.4 : 0; b.spin = (m.fl & 16) ? 0.4 : 0; b.slow = (m.fl & 32) ? 0.4 : 0;
      }
    }
    else if (m.t === 'pad' && MP.started) { const p = ca.PADS[m.i]; if (p) { p.t = ca.CONFIG.padRespawn; g.splat(p.x, p.z, '#ffd23f', 16); } }
    else if (m.t === 'fire' && MP.started) {
      const w = ca.CONFIG.weapons[m.id];
      if (m.kind === 'shot') g.bshots.push({ id: m.id, x: m.x, z: m.z, vx: m.vx, vz: m.vz, life: w.life, by: b });
      else if (m.kind === 'trap') { g.oils.push({ id: m.id, x: m.x, z: m.z, r: w.r, life: w.life, grace: w.grace }); g.splat(m.x, m.z, 'rgb(120,70,35)', 8); }
      else if (m.kind === 'buff') g.toast(MP.otherName + ': ' + w.name + '!', 900);
    }
    else if (m.t === 'hit' && MP.started && !MP.over) {
      const b2 = g.bots[0];
      g.st.vx -= m.nx * m.j; g.st.vz -= m.nz * m.j;
      if (b2) { b2.vx += m.nx * m.j; b2.vz += m.nz * m.j; }
      g.splat(g.st.x, g.st.z, 'rgb(255,200,80)', 8);
      g.hurtMe(b2);
    }
    else if (m.t === 'clk') { MP.timeLeft = m.left; if (!MP.isHost) g.timeLeft = m.left; }
    else if (m.t === 'end' && !MP.over) endMatch(ca, false);
  });
}

function renderLobby(ca, ui) {
  document.getElementById('roomcode').textContent = MP.code;
  const link = location.origin + location.pathname + '?combat=1&mp=1&room=' + MP.code;
  const ml = document.getElementById('mplink'); ml.textContent = link;
  ml.onclick = () => { try { navigator.clipboard.writeItem ? null : null; navigator.clipboard.writeText(link); ml.textContent = 'Link copied!'; setTimeout(() => ml.textContent = link, 1500); } catch (e) {} };
  document.getElementById('roomsub').textContent = MP.isHost ? 'Share the code or link. The match starts when you tap Start.' : 'Waiting for the host to start...';
  const allRdy = MP.players.length >= 2 && MP.players.every((p) => p.ready);
  document.getElementById('roster').innerHTML = MP.players.map((p) => '<div class="pl">' + (p.host ? '&#9733; ' : '') + (p.name || 'Player') + (p.id === MP.id ? ' (you)' : '') + ' <span class="rdy' + (p.ready ? ' on' : '') + '">' + (p.ready ? 'READY \u2713' : 'not ready') + '</span></div>').join('') + (MP.players.length < 2 ? '<div class="pl" style="opacity:.5">waiting for player 2...</div>' : '');
  const meEntry = MP.players.find((p) => p.id === MP.id);
  ui.rdy.className = 'mpbtn alt' + (meEntry && meEntry.ready ? ' on' : '');
  ui.rdy.textContent = meEntry && meEntry.ready ? 'READY \u2713 (tap to cancel)' : "I'm READY";
  const rm0 = document.getElementById('roommsg');
  if (!MP.started && MP.players.length >= 2 && !allRdy) rm0.textContent = MP.isHost ? 'Everyone must tap READY before you can start.' : 'Tap READY so the host can start.';
  else if (!MP.started && allRdy) rm0.textContent = MP.isHost ? 'Everyone is READY - start when you like!' : 'All set! Waiting for the host to start...';
  // color picker: earlier joiners' colors are locked for later players
  const COLCSS = ['#19c6c6', '#3a78f2', '#e63946', '#ff8c1a', '#ffd23f', '#9b59d6'];
  const rc0 = document.getElementById('roomcolors'); rc0.innerHTML = '';
  const myIdx = MP.players.findIndex((p) => p.id === MP.id);
  const taken = new Set(MP.players.slice(0, Math.max(0, myIdx)).map((p) => p.color));
  COLCSS.forEach((hex, i) => {
    const d = el('button', null, ''); d.className = 'cdot2'; d.style.background = hex;
    const isTaken = taken.has(i);
    const isMine = meEntry && meEntry.color === i;
    if (isMine) d.classList.add('on');
    if (isTaken && !isMine) { d.classList.add('taken'); d.disabled = true; d.title = 'Taken'; }
    else d.onclick = () => {
      if (meEntry) meEntry.color = i;
      MP.color = i;
      try { localStorage.setItem('ca-color', String(i)); } catch (e) {}
      if (MP.isHost) sendLobbyRoster();
      else if (MP.net) MP.net.send({ t: 'color', id: MP.id, color: i });
      renderLobby(ca, ui);
    };
    rc0.appendChild(d);
  });
  const rm = document.getElementById('roommap');
  if (MP.isHost) {
    rm.innerHTML = '';
    for (const id of ca.MAP_IDS) {
      const c = el('button', null, ca.MAPS_USE[id].name); c.className = 'mchip m-' + id + (ca.mapId() === id ? ' on' : '');
      c.onclick = () => { ca.getGame().setMap(id); MP.players.forEach((p) => { p.ready = false; }); MP.net.send({ t: 'map', map: id }); sendLobbyRoster(); renderLobby(ca, ui); };
      rm.appendChild(c);
    }
  } else rm.innerHTML = '<div style="font:700 14px system-ui;color:#4a2fc4">Arena: ' + ca.map().name + '</div>';
  ui.go.style.display = MP.isHost ? 'inline-block' : 'none';
  ui.go.disabled = MP.players.length < 2 || !allRdy;
  ui.go.style.opacity = ui.go.disabled ? 0.5 : 1;
}

/* ---------- match lifecycle ---------- */
function spawnOf(ca, slot) { return slot === 0 ? { x: 0, z: ca.START_Z, h: Math.PI } : { x: 0, z: -ca.START_Z, h: 0 }; }

async function beginMatch(ca, ui, m) {
  const g = ca.getGame();
  ui.rc.style.display = 'none';
  document.getElementById('startcard').style.display = 'none';
  await g.setMap(m.map);
  const other = m.roster.find((r) => r.id !== MP.id) || { name: 'Rival', color: 1 };
  MP.slot = m.roster.findIndex((r) => r.id === MP.id); if (MP.slot < 0) MP.slot = 1;
  MP.otherName = other.name || 'Rival';
  MP.on = true; MP.started = true; MP.over = false; MP.buf = [];
  MP.myFx = { freeze: 0, spin: 0, slow: 0, dir: 1 };
  g.setCar(MP.color);
  const rs = spawnOf(ca, MP.slot ^ 1), oCol = ca.PALETTE[other.color] || ca.PALETTE[1];
  g.bots = [{ x: rs.x, z: rs.z, h: rs.h, freeze: 0, vx: 0, vz: 0, spin: 0, slow: 0, dir: 1, img: ca.tintCar(g.img.car, oCol.d || 0), wp: null, wpT: 0, stuck: 0, hp: ca.HP_MAX, out: false, outAt: 0, atT: 1e9, lh: 0, pts: 0, dmg: 0, deaths: 0, rT: 0, inv: 0, hitCd: 0, name: MP.otherName, remote: true, quizTag: false }];
  Object.assign(g.st, spawnOf(ca, MP.slot), { vx: 0, vz: 0, yaw: 0, steer: 0 });
  g.cam.x = g.st.x; g.cam.z = g.st.z;
  g.hp = ca.HP_MAX; g.pts = 0; g.dmg = 0; g.deaths = 0; g.myOut = false; g.inv = 0; g.shield = 0;
  g.timeLeft = m.sec || ca.GAME_SEC; MP.timeLeft = g.timeLeft; g.timeUp = false; g.over = false;
  g.reset = () => {};
  MP.t0 = performance.now() + (m.in || 3000);
  ui.cnt.style.display = 'flex';
  const iv = setInterval(() => {
    const left = MP.t0 - performance.now();
    if (left <= 0) { clearInterval(iv); ui.cnt.textContent = 'GO!'; g.hold = false; g.last = performance.now(); g.acc = 0; setTimeout(() => { ui.cnt.style.display = 'none'; }, 700); }
    else ui.cnt.textContent = Math.ceil(left / 1000);
  }, 100);
}

function endMatch(ca, byLeave) {
  if (MP.over) return;
  MP.over = true;
  const g = ca.getGame();
  if (MP.isHost && MP.net) MP.net.send({ t: 'end' });
  if (!g.over) g.endRound();
}

/* ---------- remote-car interpolation: 110 ms buffer, velocity extrapolation cap ---------- */
function updRemote(ca, g, b) {
  const buf = MP.buf; if (!buf.length || !b) return;
  const rt = performance.now() - 110;
  let i = buf.length - 1;
  while (i > 0 && buf[i - 1].rt > rt) i--;
  const lh = (h0, h1, a) => h0 + Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)) * a;
  if (i > 0) {
    const p = buf[i - 1], q = buf[i], a = Math.max(0, Math.min(1, (rt - p.rt) / Math.max(1, q.rt - p.rt)));
    b.x = p.x + (q.x - p.x) * a; b.z = p.z + (q.z - p.z) * a; b.h = lh(p.h, q.h, a);
    b.vx = q.vx; b.vz = q.vz;
  } else {
    const q = buf[buf.length - 1], ex = Math.min(120, performance.now() - 110 - q.rt) / 1000;
    b.x = q.x + q.vx * ex; b.z = q.z + q.vz * ex; b.h = q.h; b.vx = q.vx; b.vz = q.vz;
  }
}

/* ---------- own state broadcast: 20 Hz + host clock 1 Hz ---------- */
function netTick(ca, g, now) {
  if (!MP.started || MP.over || !MP.net) return;
  if (now - MP.lastSend >= 50) {
    MP.lastSend = now;
    const st = g.st, fx = MP.myFx;
    const fl = (g.shield > 0 ? 1 : 0) | (g.quiz ? 2 : 0) | (g.myOut ? 4 : 0) | (fx.freeze > 0 ? 8 : 0) | (fx.spin > 0 ? 16 : 0) | (fx.slow > 0 ? 32 : 0);
    MP.net.send({ t: 'st', x: +st.x.toFixed(2), z: +st.z.toFixed(2), h: +st.h.toFixed(3), vx: +st.vx.toFixed(2), vz: +st.vz.toFixed(2), hp: g.hp, pts: g.pts, dmg: Math.round(g.dmg * 100) / 100, right: g.stats.right, asked: g.stats.asked, fl });
  }
  if (MP.isHost && now - MP.lastClk >= 1000) { MP.lastClk = now; MP.net.send({ t: 'clk', left: g.timeLeft }); }
}

/* ---------- Game overrides (MP mode) ---------- */
let ca = null;

function drawTags(g) {
  const b = g.bots[0]; if (!b || !MP.on) return;
  const ctx = g.g;
  ctx.save(); ctx.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
  ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tag = (x, z, txt, col) => {
    const px = g.px(x), py = g.py(z) - ca.CAR_R * 2.9 * g.S, w = ctx.measureText(txt).width + 16;
    ctx.fillStyle = 'rgba(20,10,60,.65)'; ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(px - w / 2, py - 11, w, 22, 11); else ctx.rect(px - w / 2, py - 11, w, 22);
    ctx.fill(); ctx.fillStyle = col || '#fff'; ctx.fillText(txt, px, py + 1);
  };
  tag(b.x, b.z, b.name + (b.quizTag ? ' · answering...' : ''));
  tag(g.st.x, g.st.z, 'You', '#ffe08a');
  ctx.restore();
}

function installOverrides() {
  const C = ca.CONFIG, keys = ca.getKeys(), stick = ca.getStick(), COLS = ca.COLS, WALL = ca.WALL, PADS = ca.PADS, RAMPS = ca.RAMPS, CAR_R = ca.CAR_R, HP_MAX = ca.HP_MAX;
  const G = window.__ca.getGame().constructor.prototype;

  const origOpenQuiz = G.openQuiz;
  G.openQuiz = function (pad) { origOpenQuiz.call(this, pad); if (MP.on) this.inv = 999; };
  const origQuizTick = G.quizTick;
  G.quizTick = function (dt) { const had = !!this.quiz; origQuizTick.call(this, dt); if (MP.on && had && !this.quiz) this.inv = 0; };

  const origFire = G.fire;
  G.fire = function () {
    const ns = this.shots.length, no = this.oils.length, q0 = this.queue.length;
    const id = q0 ? this.queue[Math.min(this.sel, q0 - 1)] : null;
    origFire.call(this);
    if (!MP.on || !MP.net || !id) return;
    if (this.shots.length > ns) { const sh = this.shots[this.shots.length - 1]; MP.net.send({ t: 'fire', kind: 'shot', id: sh.id, x: +sh.x.toFixed(2), z: +sh.z.toFixed(2), vx: +sh.vx.toFixed(2), vz: +sh.vz.toFixed(2) }); }
    else if (this.oils.length > no) { const o = this.oils[this.oils.length - 1]; MP.net.send({ t: 'fire', kind: 'trap', id: o.id, x: +o.x.toFixed(2), z: +o.z.toFixed(2) }); }
    else MP.net.send({ t: 'fire', kind: 'buff', id });
  };

  const origEnd = G.endRound;
  G.endRound = function () {
    if (this.over) return;
    origEnd.call(this);
    if (!MP.on) return;
    if (MP.isHost && !MP._endSent && MP.net) { MP._endSent = true; MP.net.send({ t: 'end' }); }
    MP.over = true;
    const eb = document.getElementById('endbtn');
    if (eb) { eb.textContent = 'Play again'; eb.disabled = false; eb.onclick = () => location.reload(); }
  };
}

function installWorld() {
  const C = ca.CONFIG, keys = ca.getKeys(), COLS = ca.COLS, WALL = ca.WALL, PADS = ca.PADS, RAMPS = ca.RAMPS, CAR_R = ca.CAR_R, HP_MAX = ca.HP_MAX;
  const G = window.__ca.getGame().constructor.prototype;

  G.world = function (st, dt, hit) {
    const fx = MP.myFx;
    if (fx) {
      fx.freeze = Math.max(0, fx.freeze - dt); fx.spin = Math.max(0, fx.spin - dt); fx.slow = Math.max(0, fx.slow - dt);
      if (fx.freeze > 0) { const k = Math.exp(-10 * dt); st.vx *= k; st.vz *= k; }
      if (fx.spin > 0) st.h += 9 * dt * fx.dir;
      if (fx.slow > 0) { const k = Math.exp(-1.8 * dt); st.vx *= k; st.vz *= k; }
    }
    this.hitCd = Math.max(0, this.hitCd - dt); for (const b of this.bots) b.hitCd = Math.max(0, b.hitCd - dt);
    if (!this.over && !this.hold) {
      this.inv = Math.max(0, this.inv - dt); for (const b of this.bots) b.inv = Math.max(0, b.inv - dt);
      if (this.myOut) { for (const k in keys) keys[k] = false; st.vx = st.vz = 0; this.rT -= dt; if (this.rT <= 0) { this.myOut = false; this.hp = HP_MAX; this.inv = 2.2; Object.assign(st, spawnOf(ca, MP.slot), { vx: 0, vz: 0, yaw: 0, steer: 0 }); this.toast('Back in the race!', 1200); } }
      if (MP.isHost) { this.timeLeft -= dt; if (this.timeLeft <= 0) { this.timeLeft = 0; this.timeUp = true; this.endRound(); } }
    }
    this.shield = Math.max(0, this.shield - dt); this.nitroBoost = Math.max(0, this.nitroBoost - dt); this.oilT = Math.max(0, this.oilT - dt);
    if (keys.fire && !this._fp) this.fire(); this._fp = keys.fire;
    { let on = false; for (const r of RAMPS) { const lx = st.x - r.x, lz = st.z - r.z, al = lx * r.dx + lz * r.dz, ac = -lx * r.dz + lz * r.dx; if (Math.abs(al) < r.hh && Math.abs(ac) < r.hw && st.vx * r.dx + st.vz * r.dz > 4) { on = true; break; } } if (on) { if (!this.onRamp) this.toast('Boost ramp!'); this.nitroBoost = Math.max(this.nitroBoost, 0.9); } this.onRamp = on; }
    for (let i = 0; i < PADS.length; i++) {
      const p = PADS[i];
      if (p.t > 0) { p.t -= dt; continue; }
      if (Math.hypot(st.x - p.x, st.z - p.z) < 3.4 && this.queue.length < C.queueMax) {
        if (ca.QUIZ && this.questions.ready()) { this.openQuiz(p); this.splat(p.x, p.z, '#ffd23f', 16); if (MP.net) MP.net.send({ t: 'pad', i }); }
        else if (this.grant()) { p.t = C.padRespawn; this.splat(p.x, p.z, '#ffd23f', 16); if (MP.net) MP.net.send({ t: 'pad', i }); }
      }
    }
    for (const o of this.oils) { o.life -= dt; o.grace -= dt;
      if (this.shield <= 0 && o.grace <= 0 && Math.hypot(st.x - o.x, st.z - o.z) < o.r + CAR_R * 0.2) { const k = Math.exp(-4.5 * dt); st.vx *= k; st.vz *= k; if (!this.inTrap) { this.inTrap = true; this.toast('Stuck in chocolate!'); this.shake = 0.3; } this.trapNow = true; }
      for (const b of this.bots) if (Math.hypot(b.x - o.x, b.z - o.z) < o.r + CAR_R * 0.2) { const k = Math.exp(-4.5 * dt); b.vx *= k; b.vz *= k; b.slow = Math.max(b.slow, 0.4); } }
    if (!this.trapNow) this.inTrap = false; this.trapNow = false;
    compact2(this.oils, (o) => o.life > 0);
    for (const sh of this.shots) {
      const w = C.weapons[sh.id]; sh.life -= dt; let tb = null, best = 1e9;
      for (const b of this.bots) { if (b.out) continue; const dx = b.x - sh.x, dz = b.z - sh.z, d = Math.hypot(dx, dz), dot = (dx * sh.vx + dz * sh.vz) / (d * Math.hypot(sh.vx, sh.vz) || 1); if (dot > 0.6 && d < 45 && d < best) { best = d; tb = b; } }
      if (tb) { const sp = Math.hypot(sh.vx, sh.vz), a0 = Math.atan2(sh.vx, sh.vz), a1 = Math.atan2(tb.x - sh.x, tb.z - sh.z); let da = a1 - a0; while (da > Math.PI) da -= 6.283; while (da < -Math.PI) da += 6.283; const a = a0 + Math.max(-3.2 * dt, Math.min(3.2 * dt, da)); sh.vx = Math.sin(a) * sp; sh.vz = Math.cos(a) * sp; }
      sh.x += sh.vx * dt; sh.z += sh.vz * dt;
      let boom = sh.life <= 0;
      for (const b of this.bots) if (!b.out && Math.hypot(b.x - sh.x, b.z - sh.z) < CAR_R + 1.0) { this.hurtBot(b); if (w.freeze) { b.freeze = w.freeze; } else { b.spin = w.spin; b.slow = w.slow; b.dir = Math.random() < 0.5 ? -1 : 1; } boom = true; this.shake = 0.35; }
      if (!boom) { const px = sh.x - WALL.cx, pz = sh.z - WALL.cz; if (Math.abs(px) > WALL.hx - 1 || Math.abs(pz) > WALL.hz - 1) boom = true; for (const k of COLS) { const ex = k.x2 - k.x, ez = k.z2 - k.z, L2 = ex * ex + ez * ez, t = L2 ? Math.max(0, Math.min(1, ((sh.x - k.x) * ex + (sh.z - k.z) * ez) / L2)) : 0; if (Math.hypot(sh.x - (k.x + ex * t), sh.z - (k.z + ez * t)) < k.r + 0.6) boom = true; } }
      if (boom) { sh.life = -1; this.splat(sh.x, sh.z, w.glow || w.color, 16); }
    }
    compact2(this.shots, (sh) => sh.life > 0);
    for (const sh of this.bshots) {
      sh.life -= dt; sh.x += sh.vx * dt; sh.z += sh.vz * dt; let boom = sh.life <= 0;
      if (!this.myOut && Math.hypot(st.x - sh.x, st.z - sh.z) < CAR_R + 1.0) {
        const w = C.weapons[sh.id];
        if (w && fx && this.hitCd <= 0 && this.inv <= 0 && this.shield <= 0) { if (w.freeze) fx.freeze = w.freeze; else if (w.spin) { fx.spin = w.spin; fx.slow = w.slow; fx.dir = Math.random() < 0.5 ? -1 : 1; } }
        this.hurtMe(sh.by);
        boom = true;
      }
      if (!boom) { const px = sh.x - WALL.cx, pz = sh.z - WALL.cz; if (Math.abs(px) > WALL.hx - 1 || Math.abs(pz) > WALL.hz - 1) boom = true; for (const k of COLS) { const ex = k.x2 - k.x, ez = k.z2 - k.z, L2 = ex * ex + ez * ez, t = L2 ? Math.max(0, Math.min(1, ((sh.x - k.x) * ex + (sh.z - k.z) * ez) / L2)) : 0; if (Math.hypot(sh.x - (k.x + ex * t), sh.z - (k.z + ez * t)) < k.r + 0.6) boom = true; } }
      if (boom) { sh.life = -1; this.splat(sh.x, sh.z, '#ff9ad9', 12); }
    }
    compact2(this.bshots, (sh) => sh.life > 0);
    for (const b of this.bots) {
      if (!b.remote) continue;   // MP: the only "bot" is the remote player's car; no AI here
      if (b.out) { b.vx = b.vz = 0; continue; }
      b.slow = Math.max(0, b.slow - dt); b.freeze = Math.max(0, b.freeze - dt); b.spin = Math.max(0, b.spin - dt);
      const dx = st.x - b.x, dz = st.z - b.z, rr = CAR_R * 1.9, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.001, nx = dx / d, nz = dz / d; st.x += nx * (rr - d) * 0.6; st.z += nz * (rr - d) * 0.6; b.x -= nx * (rr - d) * 0.4; b.z -= nz * (rr - d) * 0.4;
        const vrel = (st.vx - b.vx) * nx + (st.vz - b.vz) * nz;
        if (vrel < 0) { const j = -1.5 * vrel * 0.5, sk = this.shield > 0 ? 1.6 : 1; st.vx += nx * j * sk; st.vz += nz * j * sk; b.vx -= nx * j; b.vz -= nz * j; if (-vrel > 7) { this.hurtMe(b); this.hurtBot(b); if (MP.on && MP.net) MP.net.send({ t: 'hit', nx: +nx.toFixed(3), nz: +nz.toFixed(3), j: +j.toFixed(2) }); } if (-vrel > 6) { this.shake = Math.min(1, -vrel / 20); this.splat((st.x + b.x) / 2, (st.z + b.z) / 2, 'rgb(255,200,80)', 8); } } }
    }
  };
}
const compact2 = (a, keep) => { let j = 0; for (let i = 0; i < a.length; i++) if (keep(a[i])) a[j++] = a[i]; a.length = j; return a; };

/* ---------- MP loop: same fixed-step engine, world keeps running while I answer ---------- */
function installLoop() {
  const G = window.__ca.getGame().constructor.prototype;
  G.loop = function (now) {
    const raw = Math.max(0.0005, (now - this.last) / 1000); this.last = now; const dt = Math.min(0.1, raw), STEP = 1 / 120;
    if (this.hold) { if (!this._hd) { this.draw(0.016); this._hd = true; } requestAnimationFrame(this.loop); return; }
    if (this.over) { requestAnimationFrame(this.loop); return; }
    if (this.quiz) { this.quizTick(raw); const k2 = ca.getKeys(); for (const k in k2) k2[k] = false; ca.getStick().mag = 0; }
    if (MP.on && MP.myFx && MP.myFx.freeze > 0) { const k2 = ca.getKeys(); for (const k in k2) k2[k] = false; ca.getStick().mag = 0; }
    this.acc += dt; let n = 0; if (!this.pp) this.snap();
    if (MP.on && this.bots[0] && this.bots[0].remote) updRemote(ca, this, this.bots[0]);
    while (this.acc >= STEP && n < 8) { this.snap(); this.physics(STEP); this.acc -= STEP; n++; }
    if (n >= 8) this.acc = 0;
    const real = this.interp(this.acc / STEP);
    if (MP.on && this.bots[0] && this.bots[0].remote) updRemote(ca, this, this.bots[0]);
    this.draw(dt);
    if (MP.on) drawTags(this);
    this.st.x = real.x; this.st.z = real.z; this.st.h = real.h;
    this.bots.forEach((b, i) => { b.x = real.b[i].x; b.z = real.b[i].z; b.h = real.b[i].h; });
    netTick(ca, this, now);
    this._ft = (this._ft || 16) * 0.95 + raw * 1000 * 0.05; this._worst = Math.max((this._worst || 0) * 0.99, raw * 1000);
    if (this._ft > 28 && this.dprCap > 1) { this.slowN = (this.slowN || 0) + 1; if (this.slowN > 60) { this.dprCap = this.dprCap > 1.5 ? 1.5 : 1; this.slowN = 0; this._ft = 16; this.resize(); } } else this.slowN = 0;
    if (ca.params.has('debug') || ca.params.has('fps')) { const e = document.getElementById('fps'); e.style.display = 'block'; e.textContent = Math.round(1000 / this._ft) + ' fps · frame ' + this._ft.toFixed(1) + ' ms · worst ' + this._worst.toFixed(0) + ' ms · steps ' + n + ' · dpr ' + this.dpr; }
    requestAnimationFrame(this.loop);
  };
  // the engine binds loop onto the instance in its constructor (this.loop = this.loop.bind(this)),
  // which shadows the prototype override above - rebind the instance copy to the MP loop.
  const gm = window.__ca.getGame();
  gm.loop = G.loop.bind(gm);
}

/* ---------- boot ---------- */
async function boot() {
  if (!MP_WANTED) return;
  if (!window.supabase) return;   // CDN unreachable: solo still works
  while (!window.__ca || !window.__ca.getGame()) await new Promise((r) => setTimeout(r, 100));
  ca = window.__ca;
  if (!ca.COMBAT) return;
  document.body.classList.add('mp');
  installOverrides(); installWorld(); installLoop();
  const ui = buildLobby(ca);
  const dots = document.getElementById('cardots');
  try { const v = parseInt(localStorage.getItem('ca-color'), 10); if (v >= 0) MP.color = v; } catch (e) {}
  [...dots.children].forEach((d, i) => d.addEventListener('click', () => { MP.color = i; }));
  const myName = () => (ui.name.value || 'Player').trim().slice(0, 20) || 'Player';

  const hostRoom = async () => {
    MP.name = myName(); MP.isHost = true; MP.code = makeCode();
    ui.err.textContent = 'Creating room...';
    window.__mpnet = MP.net = new MpNet(MP.code, { id: MP.id, name: MP.name, color: MP.color, host: true, joinedAt: Date.now(), locked: false });
    try { await MP.net.connect(); } catch (e) { ui.err.textContent = e.message; return; }
    ui.err.textContent = '';
    wireNet(ca, ui);
    document.getElementById('startcard').style.display = 'none';
    ui.rc.style.display = 'flex'; renderLobby(ca, ui);
  };
  const joinRoom = async (code) => {
    MP.name = myName(); MP.isHost = false; MP.code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    if (MP.code.length !== 5) { ui.err.textContent = 'Enter the 5-letter room code.'; return; }
    ui.err.textContent = 'Joining...';
    let attempt = 0, gen = 0;
    const roomMsg = (t) => { const rm = document.getElementById('roommsg'); if (rm) rm.textContent = t; };
    const tryJoin = async () => {
      attempt++;
      const myGen = ++gen;
      MP.players = [];
      if (MP.net) MP.net.leave();
      window.__mpnet = MP.net = new MpNet(MP.code, { id: MP.id, name: MP.name, color: MP.color, host: false, joinedAt: Date.now(), locked: false });
      try { await MP.net.connect(); } catch (e) {
        if (myGen !== gen) return;
        if (attempt < 6 && !MP.started) { ui.err.textContent = 'Retrying...'; roomMsg('Reconnecting...'); setTimeout(() => { if (myGen === gen) tryJoin(); }, 2500); }
        else { ui.err.textContent = e.message; roomMsg(e.message); }
        return;
      }
      if (myGen !== gen) { MP.net.leave(); return; }
      ui.err.textContent = '';
      wireNet(ca, ui);
      MP.net.send({ t: 'hello', me: { id: MP.id, name: MP.name, color: MP.color, host: false } });
      document.getElementById('startcard').style.display = 'none';
      ui.rc.style.display = 'flex'; renderLobby(ca, ui);
      // nudge instead of storm: re-track + re-hello while the roster is incomplete; full reconnect only after ~30s
      let nudges = 0;
      const nudge = setInterval(() => {
        if (myGen !== gen || MP.started || MP.over || MP.players.length >= 2) { clearInterval(nudge); if (MP.players.length >= 2) roomMsg(''); return; }
        nudges++;
        if (nudges <= 4 && MP.net && MP.net.ch) { roomMsg('Still connecting...'); MP.net.send({ t: 'hello', me: { id: MP.id, name: MP.name, color: MP.color, host: false } }); }
        else if (attempt < 6) { clearInterval(nudge); roomMsg('Reconnecting...'); tryJoin(); }
        else { clearInterval(nudge); roomMsg('Still no connection. Leave and join again.'); }
      }, 6000);
    };
    tryJoin();
  };
  ui.host.onclick = hostRoom;
  ui.join.onclick = () => joinRoom(ui.code.value);
  let rdyAt = 0;
  ui.rdy.onclick = () => {
    const now = Date.now(); if (now - rdyAt < 400) return; rdyAt = now;
    const meEntry = MP.players.find((p) => p.id === MP.id);
    const next = !(meEntry && meEntry.ready);
    if (meEntry) meEntry.ready = next;
    if (MP.isHost) { sendLobbyRoster(); }
    else if (MP.net) MP.net.send({ t: 'ready', id: MP.id, ready: next });
    renderLobby(ca, ui);
  };
  ui.go.onclick = () => {
    if (MP.players.length < 2 || !MP.isHost) return;
    MP.net.update({ locked: true });
    const roster = MP.players.slice(0, 2).map((p) => ({ id: p.id, name: p.name, color: p.color }));
    const m = { t: 'start', map: ca.mapId(), sec: ca.GAME_SEC, roster, in: 3000 };
    MP.net.send(m);
    beginMatch(ca, ui, m);
  };
  ui.leave.onclick = () => { if (MP.net) MP.net.leave(); location.reload(); };
  // lobby presence nudge: re-track every 3s until the match starts so a missed presence sync recovers
  const hb = setInterval(() => { if (MP.started || !MP.net || !MP.net.ch) { if (MP.started) clearInterval(hb); return; } sendLobbyRoster(); }, 3000);
  const auto = MPP_.get('room');
  if (auto) {
    // shared link: prefill the code and wait - the joiner must type their name and tap Join first
    ui.code.value = String(auto).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    try { ui.name.focus(); } catch (e) {}
  }
}
boot();
