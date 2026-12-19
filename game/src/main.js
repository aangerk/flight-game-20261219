// Emberwing Post — the dawn mail run. A complete original flight game:
// chase/cockpit view over Kestrel Isle, twelve beacon rings, then a landing
// on Runway 36. Canvas 2D with a hand-rolled perspective projector — no
// libraries, no image or sound files, no network request.
import { SoundBank } from './audio.js';
import { RINGS, RUNWAY, TOWN, buildProps, mulberry32,
  terrainColour, terrainHeight } from './world.js';

const W = 1280, H = 720;
const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
const compass = (h) => ((Math.round(h * 180 / Math.PI) % 360) + 360) % 360;

const DIFFS = {
  breeze: { label: 'Breeze', ringR: 74, fuel: 100, wind: 1.5, drain: 0.42 },
  trade: { label: 'Tradewind', ringR: 60, fuel: 88, wind: 4.5, drain: 0.5 },
  gale: { label: 'Gale', ringR: 47, fuel: 74, wind: 8.5, drain: 0.58 },
};
const props = buildProps();
const sound = new SoundBank();

// --- pre-built terrain mesh (61 x 61 vertices over 12 km) -----------------
const GRID = 61, STEP = 200, EXT = 6000;
const verts = [];
for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
  const x = -EXT + i * STEP, z = -EXT + j * STEP;
  verts.push({ x, y: terrainHeight(x, z), z });
}
const quads = [];
const jrnd = mulberry32(777);
for (let j = 0; j < GRID - 1; j++) for (let i = 0; i < GRID - 1; i++) {
  const a = verts[j * GRID + i], b = verts[j * GRID + i + 1];
  const c = verts[(j + 1) * GRID + i + 1], d = verts[(j + 1) * GRID + i];
  const h = (a.y + b.y + c.y + d.y) / 4;
  const slope = Math.max(Math.abs(b.y - a.y), Math.abs(d.y - a.y)) / STEP;
  quads.push({ idx: [j * GRID + i, j * GRID + i + 1, (j + 1) * GRID + i + 1, (j + 1) * GRID + i],
    colour: terrainColour(h, slope, jrnd()), cx: (a.x + c.x) / 2, cz: (a.z + c.z) / 2 });
}

// --- game state ------------------------------------------------------------
const S = {
  mode: 'menu', diff: 'trade', cockpit: false, paused: false, shot: null,
  pos: { x: 900, y: 270, z: -2050 }, heading: 0.55, pitch: 0.02, roll: -0.16,
  speed: 62, throttle: 0.72, fuel: 88, score: 0, ring: 0, time: 0,
  vspeed: 0, airborne: true, warnT: 0, toastT: 0, shake: 0, best: 0,
  trail: [], puffs: [], flash: 0,
};
const keys = new Set();
const mouse = { x: 0, y: 0, active: false };
let lastTs = 0, elapsed = 0;

function toast(msg, secs = 2.6) {
  const el = $('toast'); el.textContent = msg; el.classList.remove('hidden');
  S.toastT = secs;
}
function resetRun() {
  const d = DIFFS[S.diff];
  Object.assign(S, { mode: 'fly', paused: false, score: 0, ring: 0, time: 0,
    fuel: d.fuel, throttle: 0, speed: 0, pitch: 0, roll: 0, heading: 0,
    vspeed: 0, airborne: false, trail: [], puffs: [], flash: 0 });
  S.pos = { x: RUNWAY.x, y: 17, z: RUNWAY.z - RUNWAY.length / 2 + 60 };
  $('menu').classList.add('hidden'); $('end').classList.add('hidden');
  toast('✉ Mail aboard — W for throttle, pull ↑ past 65 kt to lift off', 4);
}
function endRun(won, title, story) {
  S.mode = won ? 'win' : 'crash';
  sound.setFlight(0, 0, false);
  if (won) { sound.fanfare(); S.best = Math.max(S.best, S.score); }
  else { sound.crash(); S.shake = 14; }
  $('end-kicker').textContent = won ? '✉ Kestrel Isle Airmail Co. · delivered'
    : '✉ Kestrel Isle Airmail Co. · incident report';
  $('end-title').textContent = title;
  $('end-story').textContent = story;
  const mins = Math.floor(S.time / 60), secs = Math.floor(S.time % 60);
  $('end-pips').innerHTML = Array.from({ length: 12 }, (_, i) =>
    `<i class="${i < S.ring ? 'done' : ''}"></i>`).join('');
  $('end-stats').innerHTML = [
    [S.score.toLocaleString(), 'score'], [`${S.ring} / 12`, 'beacon rings'],
    [`${mins}:${String(secs).padStart(2, '0')}`, 'flight time'],
    [`${Math.max(0, Math.round(S.fuel))}%`, 'fuel remaining'],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  setTimeout(() => $('end').classList.remove('hidden'), won ? 350 : 900);
}

// --- input -----------------------------------------------------------------
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyC') { S.cockpit = !S.cockpit; toast(S.cockpit ? '🛩 Cockpit view' : '🛩 Chase view', 1.4); }
  if (e.code === 'KeyP' && S.mode === 'fly') {
    S.paused = !S.paused; $('paused').classList.toggle('hidden', !S.paused);
  }
  if (e.code === 'KeyM') toast(sound.toggleMute() ? '🔇 Sound off' : '🔊 Sound on', 1.4);
  if (e.code === 'KeyR' && S.mode !== 'menu') { sound.ensure(); resetRun(); }
  if (e.code === 'Enter' && S.mode === 'menu') { sound.ensure(); resetRun(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  mouse.y = ((e.clientY - r.top) / r.height) * 2 - 1;
  mouse.active = true;
});
canvas.addEventListener('pointerdown', () => sound.ensure());
document.querySelectorAll('.diff').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.diff').forEach((x) => x.classList.remove('sel'));
  b.classList.add('sel'); S.diff = b.dataset.diff; sound.ensure(); sound.click();
}));
$('start-btn').addEventListener('click', () => { sound.ensure(); sound.click(); resetRun(); });
$('again-btn').addEventListener('click', () => { sound.ensure(); resetRun(); });
$('menu-btn').addEventListener('click', () => {
  $('end').classList.add('hidden'); $('menu').classList.remove('hidden');
  S.mode = 'menu'; stageScenic();
});

// --- flight model ----------------------------------------------------------
function update(dt) {
  if (S.toastT > 0) { S.toastT -= dt; if (S.toastT <= 0) $('toast').classList.add('hidden'); }
  if (S.mode === 'menu') { // gentle autopilot behind the title panel
    S.heading += dt * 0.045; S.roll = lerp(S.roll, -0.22, dt);
    flyForward(dt, true); return;
  }
  if (S.mode !== 'fly' || S.paused || S.shot) return;
  S.time += dt;
  const d = DIFFS[S.diff];
  // Controls: arrows bank/pitch, mouse steers toward its offset, A/D rudder.
  let rollIn = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  let pitchIn = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  if (mouse.active && !rollIn && !pitchIn) {
    rollIn = clamp(mouse.x * 1.6, -1, 1);
    pitchIn = clamp(-mouse.y * 1.4, -1, 1);
  }
  if (keys.has('KeyW')) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (keys.has('KeyS')) S.throttle = clamp(S.throttle - dt * 0.7, 0, 1);
  const boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const brake = keys.has('Space');
  const stalled = S.airborne && S.speed < 27;
  const targetRoll = S.airborne ? rollIn * 1.05 : 0;
  S.roll = lerp(S.roll, targetRoll, 1 - Math.exp(-dt * 3.2));
  if (S.airborne) {
    S.pitch = clamp(S.pitch + pitchIn * dt * 0.62, -0.62, 0.55);
    if (!pitchIn) S.pitch = lerp(S.pitch, 0, dt * 0.35);
    if (stalled) S.pitch = lerp(S.pitch, -0.42, dt * 1.6);
    S.heading += Math.tan(S.roll) * 9.81 / Math.max(30, S.speed) * dt * 0.92;
    S.heading += ((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)) * dt * 0.22;
  } else if (pitchIn > 0 && S.speed > 33) {
    S.airborne = true; S.pitch = 0.16; toast('🛫 Airborne — follow the amber rings', 2.6);
  }
  const thrust = S.fuel > 0 ? S.throttle : 0;
  const target = 14 + thrust * 64 + (boost && S.fuel > 0 ? 17 : 0) - (brake ? 26 : 0);
  S.speed += clamp(target - S.speed, -26 * dt, 13 * dt);
  S.speed = clamp(S.speed - Math.sin(S.pitch) * 21 * dt, 0, 108);
  if (S.fuel > 0) S.fuel = Math.max(0, S.fuel - dt * d.drain * (0.35 + S.throttle) * (boost ? 1.9 : 1));
  flyForward(dt, false);
  // Wind drift (tradewinds blow off the bay, from the south-east).
  if (S.airborne) { S.pos.x -= d.wind * dt * 0.8; S.pos.z += d.wind * dt * 0.45; }
  // Wingtip vapour + exhaust puffs.
  if (S.airborne && Math.abs(S.roll) > 0.45 && S.speed > 45) {
    S.trail.push({ ...S.pos, life: 1.6 });
    if (S.trail.length > 90) S.trail.shift();
  }
  S.trail.forEach((p) => { p.life -= dt; });
  S.trail = S.trail.filter((p) => p.life > 0);
  if (S.throttle > 0.15 && Math.random() < 0.55) {
    S.puffs.push({ x: S.pos.x - Math.sin(S.heading) * 9, y: S.pos.y - 1,
      z: S.pos.z - Math.cos(S.heading) * 9, life: 0.9, s: 1 + Math.random() * 2 });
  }
  S.puffs.forEach((p) => { p.life -= dt; p.y += dt * 3; p.s += dt * 5; });
  S.puffs = S.puffs.filter((p) => p.life > 0);
  S.flash = Math.max(0, S.flash - dt * 2.2);
  checkRing(); checkGround(stalled);
  S.warnT -= dt;
  if (stalled && S.warnT <= 0) { sound.warn(); S.warnT = 0.8; }
  sound.setFlight(S.fuel > 0 ? S.throttle : 0, S.speed / 100, true);
}
function flyForward(dt, scenic) {
  const vx = Math.sin(S.heading) * Math.cos(S.pitch) * S.speed;
  const vz = Math.cos(S.heading) * Math.cos(S.pitch) * S.speed;
  S.vspeed = S.airborne || scenic ? Math.sin(S.pitch) * S.speed : 0;
  if (S.airborne && S.speed < 27 && !scenic) S.vspeed -= (27 - S.speed) * 0.55;
  S.pos.x += vx * dt; S.pos.z += vz * dt; S.pos.y += S.vspeed * dt;
  S.pos.x = clamp(S.pos.x, -5800, 5800); S.pos.z = clamp(S.pos.z, -5800, 5800);
  S.pos.y = Math.min(S.pos.y, 1250);
}
function checkRing() {
  if (S.ring >= RINGS.length || !S.airborne) return;
  const r = RINGS[S.ring], d = DIFFS[S.diff];
  const dist = Math.hypot(S.pos.x - r.x, S.pos.y - r.y, S.pos.z - r.z);
  if (dist < d.ringR) {
    const centred = 1 - dist / d.ringR;
    const pts = 400 + Math.round(centred * 600);
    S.score += pts; S.ring++; S.flash = 1;
    sound.ring(centred > 0.62);
    if (S.ring >= RINGS.length) toast('✉ All twelve rings! Bring her home to Runway 36', 4);
    else toast(centred > 0.62 ? `◎ Dead centre! +${pts} · ring ${S.ring}/12`
      : `○ Through! +${pts} · ring ${S.ring}/12`, 2.2);
  }
}
function checkGround(stalled) {
  const ground = terrainHeight(S.pos.x, S.pos.z);
  const onRunway = Math.abs(S.pos.x - RUNWAY.x) < RUNWAY.width / 2 + 8 &&
    Math.abs(S.pos.z - RUNWAY.z) < RUNWAY.length / 2;
  if (!S.airborne) { S.pos.y = 17; return; }
  if (S.pos.y > ground + 3.2) return;
  const gentle = S.vspeed > -7.5 && S.speed < 60 && Math.abs(S.roll) < 0.4;
  const aligned = Math.abs(angDiff(S.heading, 0)) < 0.38 ||
    Math.abs(angDiff(S.heading, Math.PI)) < 0.38;
  if (onRunway && gentle && aligned) {
    if (S.ring >= RINGS.length) {
      const timeBonus = Math.max(0, 2400 - Math.round(S.time) * 6);
      const fuelBonus = Math.round(S.fuel) * 12;
      S.score += 1500 + timeBonus + fuelBonus;
      S.pos.y = 17; S.airborne = false;
      endRun(true, 'MAIL DELIVERED',
        `Wheels kiss Runway 36 as the harbour bells ring. Landing +1,500 · ` +
        `time bonus +${timeBonus.toLocaleString()} · fuel bonus +${fuelBonus.toLocaleString()}. ` +
        `Twelve villages get their letters with breakfast.`);
    } else {
      S.pos.y = 17; S.airborne = false; S.pitch = 0; S.roll = 0; sound.thump();
      toast('🛬 Down safe — but the mail is still aboard. Take off and finish the rings!', 4);
    }
    return;
  }
  const where = ground < 1 ? 'the harbour water' : onRunway ? 'Runway 36, far too hard'
    : 'the pine slopes of Kestrel Isle';
  endRun(false, stalled ? 'STALLED IN' : 'DOWN IN THE DAWN',
    `The Emberwing met ${where} at ${Math.round(S.speed * 1.94)} knots. ` +
    `The letters are damp, the pilot is sheepish, and the kettle is on. Fly again.`);
}

// --- camera + projector ----------------------------------------------------
let cam = null;
function buildCamera() {
  const sh = Math.sin(S.heading), ch = Math.cos(S.heading);
  const sp = Math.sin(S.pitch), cp = Math.cos(S.pitch);
  const fwd = [sh * cp, sp, ch * cp];
  const right0 = [ch, 0, -sh];
  const up0 = [-sh * sp, cp, -ch * sp];
  const cr = Math.cos(S.roll), sr = Math.sin(S.roll);
  const right = right0.map((v, i) => v * cr - up0[i] * sr);
  const up = right0.map((v, i) => v * sr + up0[i] * cr);
  let pos;
  if (S.cockpit && S.mode !== 'menu') {
    pos = [S.pos.x + up0[0] * 3.4, S.pos.y + 3.4, S.pos.z + up0[2] * 3.4];
  } else {
    pos = [S.pos.x - fwd[0] * 52, S.pos.y - fwd[1] * 52 + 15, S.pos.z - fwd[2] * 52];
  }
  const shake = S.shake > 0 ? (Math.random() - 0.5) * S.shake : 0;
  S.shake = Math.max(0, S.shake - 0.6);
  cam = { pos, fwd, right, up, f: S.cockpit ? 780 : 900,
    cx: W / 2 + (S.mode === 'menu' ? 255 : 0) + shake, cy: 322 + shake };
}
function project(x, y, z) {
  const dx = x - cam.pos[0], dy = y - cam.pos[1], dz = z - cam.pos[2];
  const cz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
  if (cz < 2) return null;
  const cx = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
  const cy = dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2];
  return { x: cam.cx + (cx / cz) * cam.f, y: cam.cy - (cy / cz) * cam.f, z: cz,
    s: cam.f / cz };
}
function poly(points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
function haze(c, dist) {
  const t = clamp((dist - 1400) / 5200, 0, 0.82);
  return c.map((v, i) => lerp(v, [246, 196, 158][i], t));
}

// --- scene rendering -------------------------------------------------------
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2c4a7c'); g.addColorStop(0.34, '#7d9cc4');
  g.addColorStop(0.52, '#f2c48d'); g.addColorStop(0.62, '#f7a56b');
  g.addColorStop(0.72, '#c97e5e'); g.addColorStop(1, '#274b63');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Sun low in the east, with a warm halo.
  const sunDir = [0.72, 0.24, 0.42];
  const p = project(cam.pos[0] + sunDir[0] * 9000, cam.pos[1] + sunDir[1] * 9000,
    cam.pos[2] + sunDir[2] * 9000);
  if (p) {
    const halo = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 330);
    halo.addColorStop(0, 'rgba(255,236,190,0.95)');
    halo.addColorStop(0.16, 'rgba(255,196,110,0.55)');
    halo.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = halo; ctx.fillRect(p.x - 330, p.y - 330, 660, 660);
    ctx.beginPath(); ctx.arc(p.x, p.y, 25, 0, TAU);
    ctx.fillStyle = '#fff3d0'; ctx.fill();
  }
  // Fading dawn stars up high.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  const sr = mulberry32(42);
  for (let i = 0; i < 70; i++) {
    const x = sr() * W, y = sr() * 190;
    ctx.globalAlpha = (1 - y / 200) * 0.7;
    ctx.fillRect(x, y, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;
}
// Sea surface filling everything below the horizon line, so looking down
// past the island's edge never shows sky through the water.
function drawSea() {
  const horizonY = cam.cy + Math.tan(S.pitch) * cam.f * 0.9;
  ctx.save();
  ctx.translate(cam.cx, horizonY); ctx.rotate(S.roll * 0.92);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#7fa8bd'); g.addColorStop(0.25, '#3d7d99');
  g.addColorStop(1, '#1d4e68');
  ctx.fillStyle = g;
  ctx.fillRect(-W, 0, W * 2, H * 1.6);
  // Dawn glitter: short bright strokes scattered on the water.
  const sr = mulberry32(99);
  ctx.strokeStyle = 'rgba(255,214,150,0.5)'; ctx.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const x = (sr() - 0.5) * W * 1.7, y = 14 + Math.pow(sr(), 1.6) * H * 0.75;
    const len = 8 + sr() * 30 * (0.4 + y / H);
    ctx.globalAlpha = 0.16 + sr() * 0.4;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
function drawClouds() {
  const list = props.clouds.map((c) => ({ c, p: project(c.x, c.y, c.z) }))
    .filter((o) => o.p && o.p.z < 11000).sort((a, b) => b.p.z - a.p.z);
  for (const { c, p } of list) {
    const w = c.s * p.s * 0.62, hgt = w * 0.3;
    if (w < 8 || p.x < -w || p.x > W + w) continue;
    const warm = 238 + c.tone * 17;
    ctx.fillStyle = `rgba(${warm},${212 + c.tone * 22},${210},${clamp(0.42 - p.z / 18000, 0.1, 0.42)})`;
    for (const [ox, oy, s] of [[0, 0, 1], [-0.4, 0.16, 0.62], [0.42, 0.14, 0.68], [0.08, -0.3, 0.55], [-0.18, -0.2, 0.48]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * hgt, w * 0.5 * s, hgt * 0.62 * s, 0, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,170,120,0.28)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + hgt * 0.34, w * 0.46, hgt * 0.3, 0, 0, TAU); ctx.fill();
  }
}
function drawTerrain() {
  const projected = verts.map((v) => project(v.x, v.y, v.z));
  const draw = [];
  for (const q of quads) {
    const pts = q.idx.map((i) => projected[i]);
    if (pts.some((p) => !p)) continue;
    const z = (pts[0].z + pts[2].z) / 2;
    if (z > 8200) continue;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    if (Math.max(...xs) < -60 || Math.min(...xs) > W + 60 ||
        Math.max(...ys) < -60 || Math.min(...ys) > H + 60) continue;
    draw.push({ pts, z, colour: q.colour });
  }
  draw.sort((a, b) => b.z - a.z);
  for (const q of draw) poly(q.pts, rgba(haze(q.colour, q.z)));
}
function drawRunway() {
  const { x, z, length, width } = RUNWAY, y = 17.2;
  const corners = [[x - width / 2, z - length / 2], [x + width / 2, z - length / 2],
    [x + width / 2, z + length / 2], [x - width / 2, z + length / 2]]
    .map(([px, pz]) => project(px, y, pz));
  if (corners.some((p) => !p)) return;
  poly(corners, '#3c4148');
  // Apron + hangars beside the strip.
  const apron = [[x + width / 2, z - 240], [x + 190, z - 240], [x + 190, z + 60],
    [x + width / 2, z + 60]].map(([px, pz]) => project(px, y - 0.2, pz));
  if (apron.every(Boolean)) poly(apron, '#565b60');
  // Threshold piano keys, centreline dashes, edge lights.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 6; i++) {
    const lx = x - width / 2 + 5 + i * (width - 10) / 5;
    const a = project(lx, y + 0.3, z - length / 2 + 14);
    const b = project(lx, y + 0.3, z - length / 2 + 74);
    if (a && b) { ctx.lineWidth = Math.max(1, a.s * 2.4); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  for (let dz = -length / 2 + 130; dz < length / 2 - 60; dz += 92) {
    const a = project(x, y + 0.3, z + dz), b = project(x, y + 0.3, z + dz + 46);
    if (a && b) { ctx.lineWidth = Math.max(1, a.s * 1.8); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  for (let dz = -length / 2; dz <= length / 2; dz += 82) {
    for (const side of [-1, 1]) {
      const p = project(x + side * (width / 2 + 5), y + 1.6, z + dz);
      if (!p) continue;
      const r = clamp(p.s * 1.5, 1.2, 5);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
      glow.addColorStop(0, 'rgba(255,220,140,0.95)'); glow.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, r * 4, 0, TAU); ctx.fill();
    }
  }
  // PAPI glidepath lights beside the threshold: two white, two red = on slope.
  for (let i = 0; i < 4; i++) {
    const p = project(x - width / 2 - 16 - i * 13, y + 2.2, z - length / 2 + 150);
    if (!p) continue;
    const r = clamp(p.s * 2.6, 1.6, 6);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fillStyle = i < 2 ? '#fff6e0' : '#ff4a3a';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 13; ctx.fill(); ctx.shadowBlur = 0;
  }
  const num = project(x, y + 0.4, z - length / 2 + 118);
  if (num && num.z < 2600) {
    ctx.save(); ctx.translate(num.x, num.y);
    ctx.scale(Math.min(1.5, num.s * 2.2), Math.min(2.6, num.s * 3.8));
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center'; ctx.fillText('36', 0, 0); ctx.restore();
  }
}
function box(x, y, z, w, h, colour, roof) {
  const p = project(x, y, z); if (!p || p.z > 6500) return;
  const s = p.s, bw = w * s, bh = h * s;
  if (bw < 1.5) return;
  ctx.fillStyle = colour;
  ctx.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(p.x - bw * 0.62, p.y - bh); ctx.lineTo(p.x, p.y - bh - bw * 0.34);
  ctx.lineTo(p.x + bw * 0.62, p.y - bh); ctx.closePath(); ctx.fill();
  if (bw > 9) { // lit harbour windows
    ctx.fillStyle = 'rgba(255,205,110,0.95)';
    const n = Math.min(6, Math.floor(bw / 9));
    for (let i = 0; i < n; i++) {
      ctx.fillRect(p.x - bw / 2 + 4 + i * (bw - 8) / Math.max(1, n - 1 || 1),
        p.y - bh * 0.62, Math.max(1.6, bw * 0.09), Math.max(2, bh * 0.2));
    }
  }
}
function drawProps() {
  const items = [];
  for (const t of props.trees) items.push({ kind: 'tree', o: t, p: project(t.x, t.y, t.z) });
  for (const h of props.houses) items.push({ kind: 'house', o: h, p: project(h.x, h.y, h.z) });
  for (const b of props.boats) items.push({ kind: 'boat', o: b, p: project(b.x, 0, b.z) });
  items.push({ kind: 'light', o: props.lighthouse,
    p: project(props.lighthouse.x, props.lighthouse.y, props.lighthouse.z) });
  items.filter((i) => i.p && i.p.z < 6800).sort((a, b) => b.p.z - a.p.z)
    .forEach(({ kind, o, p }) => {
      if (p.x < -90 || p.x > W + 90 || p.y < -120 || p.y > H + 60) return;
      if (kind === 'tree') {
        const s = o.s * p.s; if (s < 2) return;
        ctx.fillStyle = rgba(haze([34 + o.tone * 22, 92 + o.tone * 30, 52], p.z));
        for (let k = 0; k < 3; k++) {
          const wdt = s * (0.62 - k * 0.16), base = p.y - s * k * 0.34;
          ctx.beginPath();
          ctx.moveTo(p.x - wdt / 2, base); ctx.lineTo(p.x, base - s * 0.62);
          ctx.lineTo(p.x + wdt / 2, base); ctx.closePath(); ctx.fill();
        }
      } else if (kind === 'house') {
        const tones = [['#e8dcc4', '#a34a32'], ['#d9e2e8', '#5d7186'],
          ['#f2d8b8', '#8a5a3b'], ['#e6c9c9', '#7c4a52']];
        const [wall, roof] = tones[Math.floor(o.tone * 4) % 4];
        box(o.x, o.y, o.z, o.w, o.h, wall, roof);
      } else if (kind === 'boat') {
        const s = p.s; if (s < 0.02) return;
        // White wake V trailing the hull.
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1, 1.6 * s);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y + 4 * s); ctx.lineTo(p.x - 42 * s, p.y + 13 * s);
        ctx.moveTo(p.x, p.y + 4 * s); ctx.lineTo(p.x + 42 * s, p.y + 13 * s);
        ctx.stroke();
        ctx.fillStyle = '#5d4232';
        ctx.beginPath();
        ctx.moveTo(p.x - 15 * s, p.y); ctx.lineTo(p.x + 15 * s, p.y);
        ctx.lineTo(p.x + 9 * s, p.y + 5 * s); ctx.lineTo(p.x - 9 * s, p.y + 5 * s);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,248,232,0.96)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 34 * s); ctx.lineTo(p.x, p.y - 2 * s);
        ctx.lineTo(p.x + 17 * s, p.y - 2 * s); ctx.closePath(); ctx.fill();
      } else { // lighthouse with a sweeping dawn beam
        const s = p.s, hgt = 86 * s, wdt = 17 * s;
        for (let k = 0; k < 5; k++) {
          ctx.fillStyle = k % 2 ? '#c33f2e' : '#f6efe2';
          const y0 = p.y - hgt * k / 5, y1 = p.y - hgt * (k + 1) / 5;
          const w0 = wdt * (1 - k * 0.09), w1 = wdt * (1 - (k + 1) * 0.09);
          ctx.beginPath();
          ctx.moveTo(p.x - w0 / 2, y0); ctx.lineTo(p.x + w0 / 2, y0);
          ctx.lineTo(p.x + w1 / 2, y1); ctx.lineTo(p.x - w1 / 2, y1);
          ctx.closePath(); ctx.fill();
        }
        const lampY = p.y - hgt - 6 * s;
        const beamA = elapsed * 0.5;
        const grad = ctx.createLinearGradient(p.x, lampY,
          p.x + Math.cos(beamA) * 340 * s, lampY + Math.sin(beamA) * 60 * s);
        grad.addColorStop(0, 'rgba(255,240,180,0.5)'); grad.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.moveTo(p.x, lampY);
        ctx.lineTo(p.x + Math.cos(beamA) * 340 * s, lampY + Math.sin(beamA) * 60 * s - 26 * s);
        ctx.lineTo(p.x + Math.cos(beamA) * 340 * s, lampY + Math.sin(beamA) * 60 * s + 26 * s);
        ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, lampY, Math.max(2, 6 * s), 0, TAU);
        ctx.fillStyle = '#ffeeb4'; ctx.fill();
      }
    });
  // Hangars by the apron.
  box(RUNWAY.x + 150, 14, RUNWAY.z - 170, 86, 34, '#8fa3ad', '#54626e');
  box(RUNWAY.x + 150, 14, RUNWAY.z - 40, 70, 28, '#c9b896', '#7c5a3d');
  // Gulls wheeling over the harbour.
  ctx.strokeStyle = 'rgba(255,252,244,0.9)'; ctx.lineWidth = 2;
  for (const g of props.gulls) {
    const gx = g.x + Math.sin(elapsed * 0.24 + g.phase) * 130;
    const gz = g.z + Math.cos(elapsed * 0.24 + g.phase) * 130;
    const p = project(gx, g.y + Math.sin(elapsed + g.phase) * 7, gz);
    if (!p || p.z > 2600) continue;
    const flap = Math.sin(elapsed * 7 + g.phase) * 5 * p.s;
    ctx.beginPath();
    ctx.moveTo(p.x - 11 * p.s, p.y + flap);
    ctx.quadraticCurveTo(p.x, p.y - 4 * p.s, p.x + 11 * p.s, p.y + flap);
    ctx.stroke();
  }
}
function drawRings() {
  const d = DIFFS[S.diff];
  RINGS.forEach((r, i) => {
    if (i < S.ring) return;
    const isNext = i === S.ring;
    const right = [Math.cos(r.heading), 0, -Math.sin(r.heading)];
    const pts = [];
    for (let k = 0; k <= 42; k++) {
      const a = k / 42 * TAU;
      const p = project(r.x + right[0] * Math.cos(a) * d.ringR,
        r.y + Math.sin(a) * d.ringR, r.z + right[2] * Math.cos(a) * d.ringR);
      if (p) pts.push(p);
    }
    if (pts.length < 8) return;
    const centre = project(r.x, r.y, r.z);
    const pulse = isNext ? 0.75 + Math.sin(elapsed * 4.2) * 0.25 : 1;
    if (isNext && centre) { // beacon beam + translucent disc
      const top = project(r.x, r.y + 420, r.z);
      if (top) {
        const g = ctx.createLinearGradient(0, top.y, 0, centre.y);
        g.addColorStop(0, 'rgba(255,190,90,0)'); g.addColorStop(1, 'rgba(255,190,90,0.30)');
        ctx.fillStyle = g;
        const bw = Math.max(3, centre.s * 7);
        ctx.fillRect(centre.x - bw / 2, top.y, bw, centre.y - top.y);
      }
      ctx.beginPath();
      pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath(); ctx.fillStyle = 'rgba(255,176,71,0.13)'; ctx.fill();
    }
    ctx.beginPath();
    pts.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.strokeStyle = isNext ? `rgba(255,${170 + pulse * 40},60,0.98)`
      : 'rgba(110,220,205,0.5)';
    ctx.lineWidth = clamp((centre ? centre.s : 1) * (isNext ? 5.2 : 3), 1.6, 15);
    ctx.shadowColor = isNext ? 'rgba(255,160,50,0.9)' : 'transparent';
    ctx.shadowBlur = isNext ? 18 : 0;
    ctx.stroke(); ctx.shadowBlur = 0;
    if (centre && centre.z < 4200) { // ring number pennant
      ctx.fillStyle = isNext ? '#ffb347' : 'rgba(110,220,205,0.8)';
      ctx.font = `bold ${clamp(centre.s * 17, 10, 30)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), centre.x, centre.y - d.ringR * centre.s - 8);
    }
  });
}
function drawParticles() {
  for (const p of S.trail) {
    const q = project(p.x, p.y, p.z); if (!q) continue;
    ctx.beginPath(); ctx.arc(q.x, q.y, clamp(q.s * 3.2, 1, 9), 0, TAU);
    ctx.fillStyle = `rgba(255,255,255,${p.life * 0.22})`; ctx.fill();
  }
  for (const p of S.puffs) {
    const q = project(p.x, p.y, p.z); if (!q) continue;
    ctx.beginPath(); ctx.arc(q.x, q.y, clamp(p.s * q.s, 1, 16), 0, TAU);
    ctx.fillStyle = `rgba(240,235,228,${p.life * 0.3})`; ctx.fill();
  }
}
function drawShadow() {
  const g = Math.max(0, terrainHeight(S.pos.x, S.pos.z));
  const p = project(S.pos.x, g + 1, S.pos.z);
  if (!p) return;
  const alt = S.pos.y - g;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, clamp(p.s * 46, 4, 90), clamp(p.s * 13, 2, 26), 0, 0, TAU);
  ctx.fillStyle = `rgba(20,30,40,${clamp(0.4 - alt / 1600, 0.05, 0.4)})`;
  ctx.fill();
}
// The Emberwing herself, drawn from astern: cream fuselage, ember-orange
// wings with POST lettering, glass canopy, spinning prop arc, tail feathers.
function drawPlane() {
  if (S.cockpit && S.mode !== 'menu') return;
  const cx = cam.cx, cy = 462 - S.pitch * 130;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-S.roll * 0.82); ctx.scale(0.8, 0.8);
  const bob = Math.sin(elapsed * 2.1) * 2.2;
  ctx.translate(0, bob);
  // Propeller blur ahead of the nose.
  ctx.beginPath(); ctx.ellipse(0, -66, 118, 17, 0, 0, TAU);
  ctx.fillStyle = 'rgba(60,50,44,0.16)'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -66, 118, 17, 0, 0, TAU);
  ctx.strokeStyle = 'rgba(90,70,55,0.35)'; ctx.lineWidth = 3; ctx.stroke();
  // Main wing with dihedral, aileron lines and roundels.
  const wing = (side) => {
    const g = ctx.createLinearGradient(0, 0, side * 300, 0);
    g.addColorStop(0, '#f4e3c2'); g.addColorStop(0.55, '#f0a04b'); g.addColorStop(1, '#d96f26');
    ctx.beginPath();
    ctx.moveTo(side * 16, -14); ctx.lineTo(side * 302, -52);
    ctx.lineTo(side * 316, -34); ctx.lineTo(side * 288, 6);
    ctx.lineTo(side * 20, 20); ctx.closePath();
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(120,60,25,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    // Dawn rim light along the leading edge so the wing lifts off the sky.
    ctx.beginPath();
    ctx.moveTo(side * 16, -14); ctx.lineTo(side * 302, -52);
    ctx.strokeStyle = 'rgba(255,236,190,0.95)'; ctx.lineWidth = 3.4; ctx.stroke();
    ctx.beginPath(); // aileron hinge
    ctx.moveTo(side * 170, -32); ctx.lineTo(side * 292, -2);
    ctx.strokeStyle = 'rgba(120,60,25,0.45)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(side * 238, -26, 21, 0, TAU);
    ctx.fillStyle = '#fdf6e3'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 238, -26, 13, 0, TAU);
    ctx.fillStyle = '#c33f2e'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 238, -26, 6, 0, TAU);
    ctx.fillStyle = '#ffb347'; ctx.fill();
    ctx.save(); // POST lettering along the wing
    ctx.translate(side * 118, -12); ctx.rotate(side * -0.1);
    ctx.fillStyle = 'rgba(90,40,18,0.85)';
    ctx.font = 'bold 25px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('P O S T', 0, 0); ctx.restore();
    // Navigation light at the tip.
    ctx.beginPath(); ctx.arc(side * 310, -42, 6, 0, TAU);
    ctx.fillStyle = side < 0 ? '#ff4444' : '#3dff7a';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 16; ctx.fill(); ctx.shadowBlur = 0;
  };
  wing(-1); wing(1);
  // Fuselage tapering to the tail.
  const fg = ctx.createLinearGradient(-40, 0, 40, 0);
  fg.addColorStop(0, '#c98d54'); fg.addColorStop(0.5, '#fdf0d2'); fg.addColorStop(1, '#c98d54');
  ctx.beginPath();
  ctx.moveTo(-17, -78); ctx.quadraticCurveTo(-34, -20, -27, 44);
  ctx.quadraticCurveTo(-20, 96, -8, 118); ctx.lineTo(8, 118);
  ctx.quadraticCurveTo(20, 96, 27, 44); ctx.quadraticCurveTo(34, -20, 17, -78);
  ctx.closePath(); ctx.fillStyle = fg; ctx.fill();
  ctx.strokeStyle = 'rgba(120,60,25,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  // Ember cheatline + mail pouch emblem.
  ctx.fillStyle = '#d96f26'; ctx.fillRect(-29, 26, 58, 9);
  ctx.fillStyle = '#fff7e8'; ctx.fillRect(-13, 48, 26, 18);
  ctx.strokeStyle = '#a34a32'; ctx.lineWidth = 2; ctx.strokeRect(-13, 48, 26, 18);
  ctx.beginPath(); ctx.moveTo(-13, 48); ctx.lineTo(0, 60); ctx.lineTo(13, 48); ctx.stroke();
  // Glass canopy with dawn glint.
  const cg = ctx.createLinearGradient(-20, -60, 20, 0);
  cg.addColorStop(0, '#bfe6f2'); cg.addColorStop(0.5, '#4d7fa8'); cg.addColorStop(1, '#2c4a68');
  ctx.beginPath(); ctx.ellipse(0, -34, 21, 40, 0, 0, TAU);
  ctx.fillStyle = cg; ctx.fill();
  ctx.strokeStyle = 'rgba(40,30,25,0.7)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-8, -52, 6, 17, 0.35, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fill();
  // Tailplane + striped fin and rudder.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 8, 96); ctx.lineTo(side * 108, 82);
    ctx.lineTo(side * 112, 98); ctx.lineTo(side * 10, 116); ctx.closePath();
    ctx.fillStyle = '#f0a04b'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,60,25,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-4, 118); ctx.lineTo(-4, 40); ctx.quadraticCurveTo(0, 26, 7, 34);
  ctx.lineTo(10, 118); ctx.closePath();
  ctx.fillStyle = '#c33f2e'; ctx.fill();
  ctx.fillStyle = '#fdf6e3'; ctx.fillRect(-4, 58, 13, 12); ctx.fillRect(-4, 86, 14, 12);
  // Fixed gear legs and spats peeking below the wing.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#4a3a2e'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(side * 52, 14); ctx.lineTo(side * 66, 58); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(side * 68, 66, 13, 19, 0.2 * side, 0, TAU);
    ctx.fillStyle = '#33302e'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(side * 68, 66, 6, 9, 0.2 * side, 0, TAU);
    ctx.fillStyle = '#d8d2c4'; ctx.fill();
  }
  ctx.restore();
}
function drawCockpitFrame() {
  if (!S.cockpit || S.mode === 'menu') return;
  ctx.fillStyle = 'rgba(28,24,26,0.92)';
  ctx.beginPath(); // left pillar
  ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.lineTo(330, H); ctx.lineTo(0, H);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); // right pillar
  ctx.moveTo(W, 0); ctx.lineTo(W - 150, 0); ctx.lineTo(W - 330, H); ctx.lineTo(W, H);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, 46); // brow
  ctx.strokeStyle = 'rgba(255,196,110,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(150, 46); ctx.lineTo(330, H); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 150, 46); ctx.lineTo(W - 330, H); ctx.stroke();
  // Gunsight-style mail reticle ring on the glass.
  ctx.beginPath(); ctx.arc(W / 2, 322, 54, 0, TAU);
  ctx.strokeStyle = 'rgba(255,205,110,0.55)'; ctx.lineWidth = 2.5; ctx.stroke();
}

// --- HUD + lit instrument panel --------------------------------------------
function pill(x, y, w, label, value, accent = '#ffc46e') {
  ctx.beginPath(); ctx.roundRect(x, y, w, 52, 13);
  ctx.fillStyle = 'rgba(14,22,42,0.78)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#d8c9ae'; ctx.font = 'bold 10.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.fillText(label, x + w / 2, y + 18);
  ctx.fillStyle = accent; ctx.font = 'bold 23px "Trebuchet MS", sans-serif';
  ctx.fillText(value, x + w / 2, y + 43);
}
function gauge(x, y, r, label, drawFace) {
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, TAU);
  ctx.fillStyle = '#241d20'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.75)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  const g = ctx.createRadialGradient(x, y - r * 0.4, 4, x, y, r);
  g.addColorStop(0, '#3d4658'); g.addColorStop(1, '#161c28');
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  drawFace(x, y, r);
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU);
  ctx.fillStyle = '#ffc46e'; ctx.fill();
  ctx.fillStyle = '#ffe9c4'; ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.fillText(label, x, y + r + 17);
}
function needle(x, y, r, angle, colour = '#ffd98a') {
  ctx.beginPath();
  ctx.moveTo(x - Math.sin(angle) * r * 0.18, y + Math.cos(angle) * r * 0.18);
  ctx.lineTo(x + Math.sin(angle) * r * 0.82, y - Math.cos(angle) * r * 0.82);
  ctx.strokeStyle = colour; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.stroke();
}
function ticks(x, y, r, n, from, to) {
  ctx.strokeStyle = 'rgba(255,233,196,0.85)'; ctx.lineWidth = 2;
  for (let i = 0; i <= n; i++) {
    const a = from + (to - from) * i / n;
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(a) * r * 0.78, y - Math.cos(a) * r * 0.78);
    ctx.lineTo(x + Math.sin(a) * r * 0.94, y - Math.cos(a) * r * 0.94);
    ctx.stroke();
  }
}
function drawPanel() {
  const big = S.cockpit && S.mode !== 'menu';
  const pw = big ? 920 : 800, ph = big ? 168 : 146;
  const x0 = W / 2 - pw / 2, y0 = H - ph;
  ctx.beginPath();
  ctx.moveTo(x0 - 26, H); ctx.lineTo(x0 + 30, y0 + 12);
  ctx.quadraticCurveTo(W / 2, y0 - 16, x0 + pw - 30, y0 + 12);
  ctx.lineTo(x0 + pw + 26, H); ctx.closePath();
  const g = ctx.createLinearGradient(0, y0, 0, H);
  g.addColorStop(0, '#3a3236'); g.addColorStop(0.25, '#241f24'); g.addColorStop(1, '#141114');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.65)'; ctx.lineWidth = 2.5; ctx.stroke();
  // Panel lamps.
  for (let i = 0; i < 9; i++) {
    const lx = W / 2 - 320 + i * 80;
    ctx.beginPath(); ctx.arc(lx, y0 + 16, 3.4, 0, TAU);
    ctx.fillStyle = i % 3 ? '#ffb347' : '#7dff9a';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 9; ctx.fill(); ctx.shadowBlur = 0;
  }
  const gy = y0 + ph / 2 + 2, r = big ? 52 : 42;
  const xs = [-330, -198, -66, 66, 198, 330].map((o) => W / 2 + o * (big ? 1.16 : 1));
  const knots = S.speed * 1.94, feet = Math.max(0, S.pos.y * 3.281);
  gauge(xs[0], gy, r, 'AIRSPEED kt', (x, y, rr) => {
    ticks(x, y, rr, 10, -2.35, 2.35);
    ctx.fillStyle = '#ffe9c4'; ctx.font = `bold ${rr * 0.34}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText(String(Math.round(knots)), x, y + rr * 0.62);
    needle(x, y, rr, -2.35 + clamp(knots / 210, 0, 1) * 4.7);
  });
  gauge(xs[1], gy, r, 'HORIZON', (x, y, rr) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-S.roll);
    ctx.translate(0, S.pitch * rr * 1.5);
    ctx.fillStyle = '#5d93c4'; ctx.fillRect(-rr * 1.6, -rr * 1.8, rr * 3.2, rr * 1.8);
    ctx.fillStyle = '#8a5f3d'; ctx.fillRect(-rr * 1.6, 0, rr * 3.2, rr * 1.8);
    ctx.fillStyle = '#fff'; ctx.fillRect(-rr * 1.6, -1.5, rr * 3.2, 3);
    ctx.restore();
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - rr * 0.62, y); ctx.lineTo(x - rr * 0.2, y);
    ctx.lineTo(x, y + rr * 0.16); ctx.lineTo(x + rr * 0.2, y);
    ctx.lineTo(x + rr * 0.62, y); ctx.stroke();
  });
  gauge(xs[2], gy, r, 'ALTITUDE ft', (x, y, rr) => {
    ticks(x, y, rr, 10, 0, TAU);
    ctx.fillStyle = '#ffe9c4'; ctx.font = `bold ${rr * 0.3}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(feet >= 1000 ? (feet / 1000).toFixed(1) + 'k' : String(Math.round(feet)), x, y + rr * 0.62);
    needle(x, y, rr, (feet % 1000) / 1000 * TAU);
    needle(x, y, rr * 0.62, (feet % 10000) / 10000 * TAU, '#ffb347');
  });
  gauge(xs[3], gy, r, 'HEADING °', (x, y, rr) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-S.heading);
    ctx.fillStyle = '#ffe9c4'; ctx.font = `bold ${rr * 0.36}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    for (const [t, a] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]]) {
      ctx.fillText(t, Math.sin(a) * rr * 0.68, -Math.cos(a) * rr * 0.68 + rr * 0.13);
    }
    ctx.restore(); ticks(x, y, rr, 12, 0, TAU);
    ctx.fillStyle = '#ff6b4a';
    ctx.beginPath(); ctx.moveTo(x, y - rr * 0.96);
    ctx.lineTo(x - 6, y - rr * 0.78); ctx.lineTo(x + 6, y - rr * 0.78);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe9c4'; ctx.font = `bold ${rr * 0.3}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(String(compass(S.heading)).padStart(3, '0'), x, y + rr * 0.62);
  });
  gauge(xs[4], gy, r, 'ENGINE rpm', (x, y, rr) => {
    ticks(x, y, rr, 8, -2.35, 2.35);
    needle(x, y, rr, -2.35 + (S.fuel > 0 ? S.throttle : 0) * 4.7,
      S.throttle > 0.92 ? '#ff6b4a' : '#ffd98a');
  });
  gauge(xs[5], gy, r, 'FUEL', (x, y, rr) => {
    ticks(x, y, rr, 4, -2.35, 2.35);
    ctx.fillStyle = S.fuel < 18 ? '#ff6b4a' : '#ffe9c4';
    ctx.font = `bold ${rr * 0.34}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText(Math.round(S.fuel) + '%', x, y + rr * 0.62);
    needle(x, y, rr, -2.35 + clamp(S.fuel / 100, 0, 1) * 4.7,
      S.fuel < 18 ? '#ff6b4a' : '#7dff9a');
  });
}
function drawHUD() {
  if (S.mode === 'menu') return;
  const mins = Math.floor(S.time / 60), secs = Math.floor(S.time % 60);
  pill(18, 16, 128, 'SCORE', S.score.toLocaleString());
  pill(158, 16, 128, 'BEACON RINGS', `${S.ring} / 12`,
    S.ring >= 12 ? '#7dff9a' : '#ffc46e');
  pill(W - 286, 16, 128, 'FLIGHT TIME', `${mins}:${String(secs).padStart(2, '0')}`);
  pill(W - 146, 16, 128, 'FUEL', `${Math.round(S.fuel)}%`,
    S.fuel < 18 ? '#ff6b4a' : '#7dff9a');
  // Compass tape across the top centre.
  const cw = 430, cx0 = W / 2 - cw / 2;
  ctx.beginPath(); ctx.roundRect(cx0, 16, cw, 52, 13);
  ctx.fillStyle = 'rgba(14,22,42,0.78)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,110,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx0 + 4, 20, cw - 8, 44, 10); ctx.clip();
  const hd = compass(S.heading);
  ctx.textAlign = 'center';
  for (let base = Math.floor((hd - 60) / 15) * 15; base <= hd + 60; base += 15) {
    const val = ((base % 360) + 360) % 360;
    const x = W / 2 + (base - hd) * 3.4;
    const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[val];
    ctx.fillStyle = label ? '#ffd98a' : 'rgba(255,233,196,0.6)';
    ctx.font = label ? 'bold 17px "Trebuchet MS", sans-serif' : '11px "Trebuchet MS", sans-serif';
    ctx.fillText(label || String(val).padStart(3, '0'), x, 48);
    ctx.fillRect(x - 1, 54, 2, 7);
  }
  ctx.restore();
  ctx.fillStyle = '#ff6b4a';
  ctx.beginPath(); ctx.moveTo(W / 2, 74); ctx.lineTo(W / 2 - 8, 62);
  ctx.lineTo(W / 2 + 8, 62); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe9c4'; ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`HDG ${String(hd).padStart(3, '0')}°`, W / 2, 94);
  // Speed and altitude tapes flanking the reticle.
  const tape = (x, label, value, unit, step, fmt) => {
    ctx.beginPath(); ctx.roundRect(x, 218, 92, 208, 13);
    ctx.fillStyle = 'rgba(14,22,42,0.66)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,110,0.45)'; ctx.stroke();
    ctx.fillStyle = '#d8c9ae'; ctx.font = 'bold 10.5px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center'; ctx.fillText(label, x + 46, 238);
    ctx.save();
    ctx.beginPath(); ctx.rect(x + 3, 244, 86, 150); ctx.clip();
    for (let k = -3; k <= 3; k++) {
      const v = Math.round(value / step) * step + k * step;
      if (v < 0) continue;
      const y = 322 - (v - value) / step * 42;
      ctx.fillStyle = k === 0 ? '#ffd98a' : 'rgba(255,233,196,0.72)';
      ctx.font = k === 0 ? 'bold 19px "Trebuchet MS", sans-serif' : '14px "Trebuchet MS", sans-serif';
      ctx.fillText(fmt(v), x + 46, y + 5);
    }
    ctx.restore();
    ctx.fillStyle = '#ffc46e'; ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
    ctx.fillText(unit, x + 46, 414);
    ctx.strokeStyle = '#ff6b4a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x + 4, 322); ctx.lineTo(x + 20, 322);
    ctx.moveTo(x + 72, 322); ctx.lineTo(x + 88, 322); ctx.stroke();
  };
  tape(20, 'AIRSPEED', S.speed * 1.94, 'knots', 20, (v) => String(v));
  tape(W - 112, 'ALTITUDE', Math.max(0, S.pos.y * 3.281), 'feet', 200,
    (v) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v));
  // Centre reticle + vertical-speed readout.
  ctx.strokeStyle = 'rgba(255,217,138,0.92)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(W / 2, 322, 17, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 44, 322); ctx.lineTo(W / 2 - 22, 322);
  ctx.moveTo(W / 2 + 22, 322); ctx.lineTo(W / 2 + 44, 322);
  ctx.moveTo(W / 2, 322 - 34); ctx.lineTo(W / 2, 322 - 22);
  ctx.stroke();
  ctx.fillStyle = '#ffe9c4'; ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  const vsi = Math.round(S.vspeed * 196.85 / 50) * 50;
  ctx.textAlign = 'left';
  ctx.fillText(`VS ${vsi >= 0 ? '+' : ''}${vsi} ft/min`, W / 2 + 56, 360);
  ctx.textAlign = 'center';
  // Next-objective marker (ring or runway), with off-screen arrow.
  const target = S.ring < RINGS.length ? RINGS[S.ring]
    : { x: RUNWAY.x, y: 30, z: RUNWAY.z };
  const dist = Math.hypot(S.pos.x - target.x, S.pos.y - target.y, S.pos.z - target.z);
  const p = project(target.x, target.y, target.z);
  const bearing = Math.atan2(target.x - S.pos.x, target.z - S.pos.z);
  const rel = angDiff(bearing, S.heading);
  if (p && Math.abs(rel) < 1.15 && p.x > 130 && p.x < W - 130 && p.y > 90 && p.y < 540) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3.5;
    ctx.shadowColor = 'rgba(255,160,50,0.9)'; ctx.shadowBlur = 12;
    ctx.strokeRect(-17, -17, 34, 34); ctx.restore();
    ctx.fillStyle = '#ffe9c4'; ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${S.ring < 12 ? 'RING ' + (S.ring + 1) : 'RUNWAY 36'} · ${(dist / 1000).toFixed(1)} km`,
      p.x, p.y - 34);
  } else {
    const ax = W / 2 + Math.sin(rel) * 330, ay = 322 - Math.cos(rel) * 150;
    ctx.save(); ctx.translate(clamp(ax, 150, W - 150), clamp(ay, 120, 500));
    ctx.rotate(rel);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(15, 12); ctx.lineTo(0, 4);
    ctx.lineTo(-15, 12); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#ffe9c4'; ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${S.ring < 12 ? 'RING ' + (S.ring + 1) : 'RUNWAY 36'} · ${(dist / 1000).toFixed(1)} km`,
      clamp(ax, 150, W - 150), clamp(ay, 120, 500) + 38);
  }
  // Warnings.
  const stalled = S.airborne && S.speed < 27;
  const warn = stalled ? '⚠ STALL — nose down, add throttle'
    : S.fuel <= 0 ? '⚠ TANKS DRY — glide her home'
    : S.fuel < 18 ? '⚠ LOW FUEL' : null;
  if (warn && Math.sin(elapsed * 6) > -0.35) {
    ctx.beginPath(); ctx.roundRect(W / 2 - 215, 104, 430, 40, 11);
    ctx.fillStyle = 'rgba(120,26,18,0.85)'; ctx.fill();
    ctx.strokeStyle = '#ff8a6b'; ctx.stroke();
    ctx.fillStyle = '#ffe9c4'; ctx.font = 'bold 18px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center'; ctx.fillText(warn, W / 2, 131);
  }
  if (S.flash > 0) { // golden ring-pass flash at the frame edges
    ctx.strokeStyle = `rgba(255,190,90,${S.flash * 0.75})`;
    ctx.lineWidth = 14; ctx.strokeRect(7, 7, W - 14, H - 14);
  }
}

function render() {
  buildCamera();
  drawSky(); drawSea(); drawClouds(); drawTerrain(); drawProps(); drawRunway();
  drawRings(); drawShadow(); drawParticles(); drawPlane(); drawCockpitFrame();
  // Soft vignette for a dawn-photograph feel.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(10,10,26,0.34)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (S.mode === 'fly') { drawPanel(); drawHUD(); }
}
function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts; elapsed += S.shot ? 0 : dt;
  update(dt); render();
  requestAnimationFrame(frame);
}

// --- deterministic screenshot staging (?shot=title|flight|runway|win) ------
function stageScenic() {
  Object.assign(S, { mode: 'menu', pos: { x: 420, y: 430, z: -2450 },
    heading: 0.42, pitch: 0.02, roll: -0.18, speed: 64, throttle: 0.74,
    ring: 1, score: 980, time: 41, fuel: 82, cockpit: false });
}
function stageShot(name) {
  S.shot = name; elapsed = 3.7;
  if (name === 'title') { stageScenic(); return; }
  $('menu').classList.add('hidden');
  if (name === 'flight') {
    Object.assign(S, { mode: 'fly', pos: { x: 2410, y: 208, z: -1480 },
      heading: -0.08, pitch: 0.03, roll: -0.16, speed: 68, throttle: 0.8,
      ring: 11, score: 8230, time: 196, fuel: 44, vspeed: 2.4, airborne: true });
    toast('○ Through! +920 · ring 11/12', 99);
  } else if (name === 'runway') {
    Object.assign(S, { mode: 'fly', cockpit: true,
      pos: { x: 1750, y: 145, z: -3780 }, heading: 0.01, pitch: -0.085,
      roll: 0.06, speed: 47, throttle: 0.34, ring: 12, score: 8940,
      time: 214, fuel: 31, vspeed: -2.6, airborne: true });
    toast('✉ All twelve rings! Bring her home to Runway 36', 99);
  } else if (name === 'win') {
    Object.assign(S, { mode: 'win', pos: { x: 1150, y: 240, z: -3050 },
      heading: 0.5, pitch: 0.04, roll: -0.14, speed: 58, throttle: 0.6,
      ring: 12, score: 12480, time: 243, fuel: 27, vspeed: 2 });
    $('end-kicker').textContent = '✉ Kestrel Isle Airmail Co. · delivered';
    $('end-title').textContent = 'MAIL DELIVERED';
    $('end-story').textContent =
      'Wheels kiss Runway 36 as the harbour bells ring. Landing +1,500 · ' +
      'time bonus +1,050 · fuel bonus +324. Twelve villages get their ' +
      'letters with breakfast.';
    $('end-pips').innerHTML = Array.from({ length: 12 }, () => '<i class="done"></i>').join('');
    $('end-stats').innerHTML = [
      ['12,480', 'score'], ['12 / 12', 'beacon rings'],
      ['4:03', 'flight time'], ['27%', 'fuel remaining'],
    ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
    $('end').classList.remove('hidden');
  }
  // Seed a vapour trail so the still frame still feels fast.
  S.trail = Array.from({ length: 26 }, (_, i) => ({
    x: S.pos.x - Math.sin(S.heading) * i * 13,
    y: S.pos.y - i * 0.7, z: S.pos.z - Math.cos(S.heading) * i * 13,
    life: 1.6 - i * 0.05 }));
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot); else stageScenic();
requestAnimationFrame(frame);
