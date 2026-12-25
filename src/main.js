import * as THREE from 'three';
import { V, clamp, lerp, smooth, buildCave, buildMeadow, cavePoint, nearestOnPath, path, caveLength, groundY, keepInMeadow, glowTexture } from './world.js';
import { KINDS, Animal, Eyes } from './animals.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
renderer.autoClear = false;
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.NeutralToneMapping;
let ratio = Math.min(devicePixelRatio, touch ? 1.4 : 1.75);
const camera = new THREE.PerspectiveCamera(68, 1, 0.08, 420);
camera.rotation.order = 'YXZ';
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 82 : 68; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const cave = buildCave(), meadow = buildMeadow(), glow = glowTexture();
const animals = KINDS.map((k, i) => new Animal(k, i, meadow.scene));
const rabbit = animals[0];

// ---------- lykta ----------
const lamp = new THREE.PointLight(0xffc995, 18, 24, 1.6);
lamp.castShadow = true; lamp.shadow.mapSize.set(512, 512); lamp.shadow.camera.near = 0.35; lamp.shadow.bias = -0.004; lamp.shadow.radius = 3;
const lantern = new THREE.Group();
const metal = new THREE.MeshBasicMaterial({ color: 0x2b2118, fog: false }), flame = new THREE.MeshBasicMaterial({ color: 0xffc46b, fog: false });
const bit = (geo, m, y) => { const b = new THREE.Mesh(geo, m); b.position.y = y; lantern.add(b); return b; };
bit(new THREE.CylinderGeometry(0.06, 0.07, 0.025, 12), metal, -0.075); bit(new THREE.CylinderGeometry(0.02, 0.066, 0.04, 12), metal, 0.085);
bit(new THREE.SphereGeometry(0.03, 12, 10).scale(1, 1.6, 1), flame, -0.01);
bit(new THREE.TorusGeometry(0.05, 0.005, 6, 20), metal, 0.14);
for (let i = 0; i < 4; i++) { const b = bit(new THREE.CylinderGeometry(0.004, 0.004, 0.15, 5), metal, 0); b.position.x = Math.cos(i * 1.57 + 0.78) * 0.057; b.position.z = Math.sin(i * 1.57 + 0.78) * 0.057; }
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff9d40, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.4, depthWrite: false, fog: false })); halo.scale.setScalar(0.5); lantern.add(halo); lantern.scale.setScalar(0.72);
cave.scene.add(lamp, lantern);

// ---------- hjärtan och konfetti ----------
const heartTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#ff5f8f'; x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.moveTo(32, 55); x.bezierCurveTo(-8, 28, 12, 2, 32, 20); x.bezierCurveTo(52, 2, 72, 28, 32, 55); x.stroke(); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const hearts = Array.from({ length: 40 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false })); s.visible = false; s.userData = { life: 0 }; meadow.scene.add(s); return s; });
function burst(pos, n) { for (const h of hearts) { if (h.userData.life > 0) continue; if (n-- <= 0) break; h.position.copy(pos).add(V(Math.random() - 0.5, Math.random() * 0.4 - 0.5, Math.random() - 0.5)); h.userData = { life: 1.3 + Math.random() * 0.8, k: Math.random() * 6 }; h.visible = true; } }
const CN = 320, confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.14, 0.08), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CN), flakes = [], tmp = new THREE.Object3D();
for (let i = 0; i < CN; i++) { flakes.push({ p: V(0, -99, 0), k: Math.random() * 9 }); confetti.setColorAt(i, new THREE.Color().setHSL(Math.random(), 0.9, 0.65)); }
confetti.frustumCulled = false; confetti.visible = false; meadow.scene.add(confetti);

// ---------- läge ----------
const P = { pos: cavePoint(0.012), vel: V(0, 0, 0), yaw: 0, pitch: 0, inside: true, bob: 0, y: 0 };
{ const t = path[8].t; P.yaw = Math.atan2(-t.x, -t.z); }
const S = { running: false, started: false, time: 0, s: 0, D: caveLength, m: 0, out: false, glare: 0, lampOut: 0, lampPower: 1, flick: 1, tension: 0.2, rabbit: 0, rabbitT: 0, finaleT: -1, dancing: null, cozy: false, friends: [] };
const keys = {}, stick = { x: 0, y: 0 };
let fine = null; // närmsta djuret man kan klappa

$('friends').innerHTML = KINDS.map((k) => `<i data-face="${k.face}" data-q="?"></i>`).join('');
const icons = [...$('friends').children];

// ---------- text ----------
let capT = 0, bubble = null;
const queue = [];
function caption(text, secs = 3.5, sound = false) { queue.push({ text, secs, sound }); if (queue.length > 2) queue.shift(); }
function updateText(dt) {
  capT -= dt; const el = $('caption');
  if (capT < 0) el.classList.remove('on');
  if (capT < -0.45 && queue.length) { const q = queue.shift(); el.textContent = q.text; el.classList.toggle('sound', q.sound); el.classList.add('on'); capT = q.secs; }
  const b = $('bubble');
  if (bubble && (bubble.t -= dt) > 0) {
    const p = bubble.a.top.project(camera), on = p.z < 1 && Math.abs(p.x) < 1.3;
    b.classList.toggle('on', on);
    if (on) { const w = b.offsetWidth, h = b.offsetHeight, x = clamp((p.x * 0.5 + 0.5) * innerWidth, w / 2 + 12, innerWidth - w / 2 - 12), y = clamp((0.5 - p.y * 0.5) * innerHeight, h + 84, innerHeight - 20); b.style.transform = `translate(${x - w / 2}px, ${y - h - 14}px)`; }
  } else { b.classList.remove('on'); bubble = null; }
}

// ---------- grottans manus ----------
const pool = Array.from({ length: 22 }, () => new Eyes(cave.scene, glow));
const freeEyes = () => pool.find((e) => !e.active);
let randomEyes = 7;
const once = {};
const beat = (id, cond, fn) => { if (!once[id] && cond) { once[id] = true; fn(); } };
const stations = KINDS.map((k) => ({ k, pos: cavePoint(k.spot, k.side * 0.8, k.y), state: 0, t: 0 })).sort((a, b) => a.k.spot - b.k.spot);

function caveStory(dt) {
  const s = S.s, eye = camera.position;
  beat('hello', S.time > 1.2, () => caption('Hallå? Är det någon här?'));
  for (const st of stations) {
    if (st.state === 0 && s > st.k.spot - 0.085) { st.state = 1; st.t = 6; st.eyes = freeEyes(); st.eyes?.show(st.pos, st.k.eye, st.k.size * 1.15); audio.voice(st.k.id, true, st.pos); caption(st.k.heard, 3, true); S.tension = 0.75; }
    else if (st.state === 1) {
      st.t -= dt; const d = st.pos.distanceTo(eye);
      if (st.t < 0 && d < 20) { st.t = 7; audio.voice(st.k.id, true, st.pos); }
      if (d < 5.2 || s > st.k.spot + 0.02) { st.state = 2; st.eyes?.hide(); audio.scurry(cavePoint(st.k.spot + 0.03, 0, 0.3)); }
    }
  }
  beat('n1', s > 0.2, () => caption('Vad var det där?'));
  beat('dark', s > 0.488, () => { S.lampOut = 7; audio.lampBuzz(); S.tension = 1; caption('Nej, nej … lyktan!', 2.5); });
  if (S.lampOut > 0) {
    const before = S.lampOut; S.lampOut -= dt;
    // ett par ögon i taget öppnas runt omkring en
    for (let i = 0; i < 13; i++) { const at = 5.6 - i * 0.24; if (before > at && S.lampOut <= at) { const a = P.yaw + Math.PI + (i % 2 ? 1 : -1) * (0.2 + i * 0.22), e = freeEyes(); if (e) { const k = KINDS[i % 6]; e.show(V(P.pos.x + Math.sin(a) * (3.4 + (i % 3) * 0.7), 0.6 + ((i * 0.77) % 2.3), P.pos.z + Math.cos(a) * (3.4 + (i % 3) * 0.7)), k.eye, k.size); e.crowd = true; } if (i === 4) audio.voice('hedgehog', true, eye); if (i === 9) audio.voice('bear', true, eye); } }
    if (S.lampOut <= 0) { for (const e of pool) if (e.crowd) { e.hide(); e.crowd = false; } audio.lampBuzz(); audio.scurry(eye); caption('… borta? Vart tog alla vägen?', 3.2); S.tension = 0.5; }
  }
  beat('light', S.D < 27, () => caption('Ljus! Jag ser ljus där framme!'));

  randomEyes -= dt;
  if (randomEyes < 0 && S.lampOut <= 0 && s < 0.84) {
    randomEyes = 2.2 + Math.random() * 3.5;
    const e = freeEyes(), ds = ((Math.random() < 0.7 ? 1 : -1) * (9 + Math.random() * 6)) / caveLength, k = KINDS[Math.floor(Math.random() * 6)];
    if (e && s + ds > 0.02 && s + ds < 0.88) { e.show(cavePoint(s + ds, (Math.random() < 0.5 ? -1 : 1) * 0.78, 0.5 + Math.random() * 1.9), k.eye, k.size); e.wild = 3 + Math.random() * 3; }
  }
  for (const e of pool) if (e.active && e.want && e.wild && (e.age > e.wild || e.g.position.distanceTo(eye) < 4.8)) { e.hide(); e.wild = 0; }

  // Sista ögonen: en svart siluett i ljuset som visar sig vara en kanin
  if (S.rabbit === 0 && S.D < 24) { S.rabbit = 1; rabbit.runner = true; rabbit.g.visible = true; rabbit.shade.value = 0; rabbit.g.position.set(0.9, 0, -8); rabbit.yaw = Math.PI; S.eyes = freeEyes(); S.eyes?.show(V(0.9, 0.98, -8.42), KINDS[0].eye, 0.95); audio.voice('rabbit', true, rabbit.g.position); S.tension = 0.9; }
  if (S.rabbit === 1 && S.D < 14.2) { S.rabbit = 2; S.rabbitT = 0; S.eyes?.hide(); audio.sparkle(); caption('Va? En … kanin?', 3); }
}
function rabbitStory(dt) {
  if (S.rabbit < 2) return;
  const before = S.rabbitT; S.rabbitT += dt; const hit = (t) => before < t && S.rabbitT >= t;
  if (S.rabbitT < 2) rabbit.shade.value = smooth(S.rabbitT, 0, 1.4);
  if (hit(0.9)) { rabbit.happy = 1.3; audio.voice('rabbit', false, rabbit.g.position); }
  if (hit(2.5)) { rabbit.shade.value = 1; rabbit.goal = V(0.2, 0, 3); S.tension = 0; }
  if (S.rabbitT > 3 && S.rabbit === 2 && !rabbit.goal) { S.rabbit = 3; rabbit.goal = rabbit.home.clone(); rabbit.runner = false; }
}

// ---------- ängens manus ----------
function pet(a) {
  a.happy = 3; a.hop = 0; audio.voice(a.k.id, false, a.g.position); burst(a.top, 11);
  if (!a.friend) {
    a.friend = true; S.friends.push(a); icons[a.i].classList.add('friend'); setTimeout(audio.sparkle, 350);
    $('bubble').innerHTML = `<span style="color:#d6457a">${a.k.name}</span><br>${a.k.says}`; bubble = { a, t: 6.5 };
    if (S.friends.length === 6) S.finaleT = 5.5;
    else if (S.friends.length === 1) caption('Det var alltså dig jag hörde! Undrar vilka de andra var …', 4.5);
  }
}
function finale() {
  S.dancing = { x: P.pos.x, z: P.pos.z, t: 0 }; S.cozy = true; bubble = null; audio.fanfare();
  $('banner').classList.add('on'); setTimeout(() => $('banner').classList.remove('on'), 9000);
  setTimeout(() => caption('Hur ser grottan ut nu, tro? Våga dig tillbaka in och titta!', 7), 15000);
  const r = meadow.rainbow, dx = -Math.sin(P.yaw), dz = -Math.cos(P.yaw); r.visible = true; r.position.set(P.pos.x + dx * 125, -4, P.pos.z + dz * 125); r.rotation.y = P.yaw;
  confetti.visible = true; for (const f of flakes) f.p.set(P.pos.x + (Math.random() - 0.5) * 18, P.y + 3 + Math.random() * 12, P.pos.z + (Math.random() - 0.5) * 18);
  cave.bulbs.visible = true; cave.shroomMat.color.set(0x7ff5e2);
}

// ---------- spelare ----------
function movePlayer(dt) {
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y, r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x;
  const n = Math.hypot(f, r); if (n > 1) { f /= n; r /= n; }
  const sp = lerp(2.7, 4.6, S.m) * (keys.ShiftLeft || keys.ShiftRight ? 1.65 : 1), sn = Math.sin(P.yaw), cs = Math.cos(P.yaw), k = 1 - Math.exp(-dt * 10);
  P.vel.x += ((-sn * f + cs * r) * sp - P.vel.x) * k; P.vel.z += ((-cs * f - sn * r) * sp - P.vel.z) * k;
  const p = P.pos; p.x += P.vel.x * dt; p.z += P.vel.z * dt;
  if (P.inside && p.z > 0) P.inside = false; else if (!P.inside && p.z < 0 && Math.abs(p.x) < 2.6) P.inside = true;
  if (P.inside) {
    const i = nearestOnPath(p.x, p.z), q = path[i], dx = p.x - q.p.x, dz = p.z - q.p.z;
    let along = dx * q.t.x + dz * q.t.z; const w = q.w - 0.75, lat = clamp(dx * q.r.x + dz * q.r.z, -w, w);
    if (i < 3) along = Math.max(along, 0);
    p.x = q.p.x + q.t.x * along + q.r.x * lat; p.z = q.p.z + q.t.z * along + q.r.z * lat;
    S.s = q.s; S.D = (1 - q.s) * caveLength;
  } else {
    keepInMeadow(p); S.D = -Math.max(0, p.z);
    for (const a of animals) { const dx = p.x - a.g.position.x, dz = p.z - a.g.position.z, d = Math.hypot(dx, dz), R = 0.75 * a.k.size + 0.35; if (a.g.visible && !a.goal && d < R && d > 0.01) { p.x += (dx / d) * (R - d); p.z += (dz / d) * (R - d); } }
  }
  P.y = lerp(P.y, P.inside ? 0.06 : Math.max(0.03 * (p.z < 3), groundY(p.x, p.z)), 1 - Math.exp(-dt * 12));
  const v = Math.hypot(P.vel.x, P.vel.z), b0 = P.bob; P.bob += v * dt * 1.9;
  if (v > 0.5 && Math.floor(P.bob / Math.PI) !== Math.floor(b0 / Math.PI)) audio.step(!P.inside);
  const amp = Math.min(1, v / 3);
  camera.position.set(p.x + cs * Math.cos(P.bob) * 0.025 * amp, P.y + 1.55 - Math.abs(Math.sin(P.bob)) * 0.055 * amp, p.z - sn * Math.cos(P.bob) * 0.025 * amp);
  camera.rotation.set(P.pitch, P.yaw, 0);
}

const lampOff = V(0, 0, 0);
function update(dt) {
  S.time += dt; const t = S.time;
  movePlayer(dt);
  const D = S.D; S.m = S.cozy ? 1 : 1 - smooth(D, -5, 9);
  if (!S.out && D < 34) for (const a of animals) if (a !== rabbit) a.g.visible = true;
  if (!S.out && D < 1.5) { S.out = true; S.glare = 1; S.tension = 0; icons.forEach((i) => i.classList.add('seen')); caption('Oj. Så … fint!', 3.5); for (const e of pool) e.hide(); }
  if (!S.out) { if (S.rabbit < 1) rabbit.g.visible = false; caveStory(dt); }
  rabbitStory(dt);
  for (const e of pool) e.update(dt, camera.position);
  S.tension = Math.max(S.out ? 0 : 0.22, S.tension - dt * 0.06);
  S.glare = Math.max(0, S.glare - dt / 2.8);

  // lykta: fladdrar, slocknar mitt i salen, sänks när man kommer ut
  S.flick = lerp(S.flick, 0.86 + Math.random() * 0.24 + Math.sin(t * 7) * 0.05, dt * 14);
  S.lampPower = lerp(S.lampPower, S.lampOut > 0 ? (S.lampOut > 6.4 && Math.random() < 0.5 ? 0.7 : 0) : 1, 1 - Math.exp(-dt * 20));
  const power = S.flick * S.lampPower * (1 - smooth(1 - clamp((D + 4) / 14, 0, 1), 0, 1) * 0.95);
  const down = S.out && D < 1 ? 1 : 0; lampOff.y = lerp(lampOff.y, down * -0.7, dt * 2.5);
  lantern.position.set(0.33 + Math.cos(P.bob) * 0.012, -0.24 + lampOff.y + Math.sin(P.bob * 2) * 0.01, -0.62).applyEuler(camera.rotation).add(camera.position);
  lantern.rotation.set(Math.sin(P.bob) * 0.09, P.yaw, Math.cos(P.bob) * 0.08);
  lamp.position.copy(lantern.position).add(V(0, 0.12, 0)); lamp.intensity = 18 * power; lamp.shadow.autoUpdate = power > 0.06;
  flame.color.setRGB(1, 0.62, 0.22).multiplyScalar(0.08 + 1.25 * power); halo.material.opacity = 0.42 * power;
  const cz = S.cozy ? 1 : 0; cave.hemi.intensity = lerp(cave.hemi.intensity, cz ? 2.6 : 0.16 * (0.4 + 0.6 * S.lampPower), dt * 2); cave.scene.fog.density = lerp(cave.scene.fog.density, cz ? 0.012 : 0.05, dt);
  if (cz) cave.hemi.color.lerp(tmpC.set(0xffc9d8), dt);
  const mp = cave.motes; mp.position.copy(camera.position); mp.rotation.y = t * 0.03; mp.material.opacity = 0.45 * power;

  // ängen
  meadow.update(dt, t, P.pos);
  meadow.rayMat.uniforms.a.value = P.inside ? smooth(D, 0.5, 5) : 0; meadow.rays.visible = P.inside;
  if (S.dancing) { S.dancing.t += dt; S.dancing.x = lerp(S.dancing.x, P.pos.x, dt * 1.5); S.dancing.z = lerp(S.dancing.z, Math.max(P.pos.z, 6), dt * 1.5); if (S.dancing.t > 32) S.dancing = null; }
  if (D < 40) for (const a of animals) if (a.g.visible) a.update(dt, camera.position.clone().setY(P.y), S.friends.indexOf(a), S.dancing);
  if (S.finaleT > 0 && (S.finaleT -= dt) <= 0) finale();
  if (S.cozy) meadow.rainbow.material.uniforms.a.value = Math.min(0.55, meadow.rainbow.material.uniforms.a.value + dt * 0.18);
  for (const h of hearts) { const u = h.userData; if (u.life <= 0) continue; u.life -= dt; h.position.y += dt * 0.85; h.position.x += Math.sin(t * 4 + u.k) * dt * 0.35; const q = 0.27 * Math.min(1, u.life * 2.5); h.scale.setScalar(Math.max(q, 0.001)); h.visible = u.life > 0; }
  if (confetti.visible) {
    flakes.forEach((f, i) => { f.p.y -= dt * 1.25; f.p.x += Math.sin(t * 2 + f.k) * dt * 0.6; if (f.p.y < P.y && S.dancing) f.p.set(P.pos.x + (Math.random() - 0.5) * 18, P.y + 8 + Math.random() * 4, P.pos.z + (Math.random() - 0.5) * 18); tmp.position.copy(f.p); tmp.rotation.set(t * 3 + f.k, f.k, t * 2 + f.k); tmp.updateMatrix(); confetti.setMatrixAt(i, tmp.matrix); });
    confetti.instanceMatrix.needsUpdate = true;
  }

  // vem kan jag klappa?
  fine = null; let best = 0.55; camera.getWorldDirection(fwd);
  if (!P.inside) for (const a of animals) {
    const d = a.g.position.clone().setY(a.g.position.y + a.k.size * 0.7).sub(camera.position), l = d.length(); if (l > 3.3 || a.happy > 0.6 || S.dancing) continue;
    const c = d.normalize().dot(fwd) + (a.friend ? 0 : 0.2); if (c > best) { best = c; fine = a; }
  }
  $('prompt').classList.toggle('on', !!fine && !touch); if (fine) $('prompt').textContent = `E – klappa ${fine.friend ? fine.k.name : 'försiktigt'}`;
  $('petBtn').classList.toggle('on', !!fine);
  updateText(dt);
  $('vignette').style.opacity = (1 - S.m).toFixed(3);
  $('glare').style.opacity = (S.out ? S.glare ** 1.5 * 0.92 : smooth(9 - D, 0, 9) * 0.35).toFixed(3);
  audio.updateAudio(dt, S.m, S.tension, camera.position, fwd, S.cozy);
}
const fwd = V(0, 0, -1), tmpC = new THREE.Color();

function render() {
  renderer.clear();
  if (S.D < 40) { renderer.toneMappingExposure = 0.92 + (S.cozy ? 0.3 : 1.5) * smooth(S.D, 1, 18); renderer.render(meadow.scene, camera); }
  renderer.toneMappingExposure = 1.15; renderer.render(cave.scene, camera);
}

// ---------- slinga, med automatisk upplösning om datorn är långsam ----------
let last = 0, slow = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  if (!S.running) return;
  update(Math.min(raw, 0.05)); render();
  slow = raw > 0.026 && raw < 0.3 ? slow + raw : Math.max(0, slow - raw);
  if (slow > 2.5 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.8); slow = 0; resize(); }
}

// ---------- styrning ----------
const canvas = $('game');
let locked = false;
function lock() { if (touch) return; try { const r = canvas.requestPointerLock(); r?.catch?.(() => {}); } catch { /* då funkar dra-för-att-titta */ } }
function start() {
  audio.initAudio(); S.running = S.started = true; last = performance.now();
  $('menu').classList.add('gone'); $('hud').hidden = false; $('touch').hidden = !touch; document.activeElement?.blur(); lock();
}
function pause() {
  if (!S.running) return;
  S.running = false; audio.suspendAudio(); for (const k in keys) keys[k] = false; stick.x = stick.y = 0;
  $('menu').classList.remove('gone'); $('menu').classList.toggle('day', S.out); $('start').textContent = 'Fortsätt'; $('restart').hidden = false;
  $('lead').textContent = S.cozy ? 'Alla är vänner. Till och med mörkret.' : S.out ? `${S.friends.length} av 6 djur klappade.` : 'Ta ett djupt andetag. Det är nog inte så farligt.';
}
$('start').onclick = start; $('restart').onclick = () => location.reload();
document.addEventListener('pointerlockchange', () => { const now = document.pointerLockElement === canvas; if (locked && !now) pause(); locked = now; });
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause());
addEventListener('keydown', (e) => {
  if (!S.running) return; keys[e.code] = true;
  if (e.code === 'KeyE' && !e.repeat && fine) pet(fine);
  if (e.code === 'KeyM' && !e.repeat) caption(audio.toggleMute() ? 'Ljud av' : 'Ljud på', 1);
  if (e.code === 'Escape' && !locked) pause();
  if (/Arrow|Space/.test(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
const look = (dx, dy, k) => { P.yaw -= dx * k; P.pitch = clamp(P.pitch - dy * k, -1.35, 1.35); };
const fingers = new Map();
canvas.addEventListener('pointerdown', (e) => {
  if (!S.running) return;
  if (e.pointerType === 'mouse') { if (fine) pet(fine); if (!locked) { fingers.set(e.pointerId, { look: true, x: e.clientX, y: e.clientY }); lock(); } return; }
  fingers.set(e.pointerId, { look: e.clientX > innerWidth * 0.45, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
});
addEventListener('pointermove', (e) => {
  if (!S.running) return;
  if (locked) return look(clamp(e.movementX, -200, 200), clamp(e.movementY, -200, 200), 0.0022);
  const f = fingers.get(e.pointerId); if (!f) return;
  if (f.look) { look(e.clientX - f.x, e.clientY - f.y, 0.0052); f.x = e.clientX; f.y = e.clientY; }
  else { const dx = (e.clientX - f.x0) / 55, dy = (e.clientY - f.y0) / 55, n = Math.max(1, Math.hypot(dx, dy)); stick.x = dx / n; stick.y = dy / n; $('stick').firstElementChild.style.transform = `translate(${stick.x * 35}px, ${stick.y * 35}px)`; }
});
const lift = (e) => { const f = fingers.get(e.pointerId); if (f && !f.look) { stick.x = stick.y = 0; $('stick').firstElementChild.style.transform = ''; } fingers.delete(e.pointerId); };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
$('petBtn').onclick = () => fine && pet(fine);
addEventListener('contextmenu', (e) => e.preventDefault());

// Rita allt en gång bakom menyn så att alla shaders är klara innan man når ljuset
const D0 = S.D; S.D = 0; render(); S.D = D0;
update(0.001); S.time = 0; render();
requestAnimationFrame(frame);

if (import.meta.env.DEV) window.__game = { P, S, keys, animals, update, render, pet, renderer, camera, cavePoint, path, pool, start, frame };
