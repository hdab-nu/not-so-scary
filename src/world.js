import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Två scener ritas ovanpå varandra med gemensam djupbuffert:
// grottan (svart dimma, lykta) och ängen (sol, himmel). Så kan man se
// en solig äng genom grottans mynning. Mynningen ligger i origo, ängen åt +z.

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
let seed = 7;
export const rand = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };

function hash(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function noise(x, y, z) { // -1..1
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t);
  const u = f(x - X), v = f(y - Y), w = f(z - Z), h = (a, b, c) => hash(X + a, Y + b, Z + c);
  return lerp(lerp(lerp(h(0,0,0), h(1,0,0), u), lerp(h(0,1,0), h(1,1,0), u), v), lerp(lerp(h(0,0,1), h(1,0,1), u), lerp(h(0,1,1), h(1,1,1), u), v), w) * 2 - 1;
}
export function paint(geo, color, fn) {
  const n = geo.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(), base = new THREE.Color(color), p = geo.attributes.position;
  for (let i = 0; i < n; i++) { c.copy(base); if (fn) fn(c, p.getX(i), p.getY(i), p.getZ(i)); a.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
export function merge(list) { return mergeGeometries(list.map((g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; })); }
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
export function glowTexture(stops = [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  stops.forEach((s) => g.addColorStop(...s)); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ==================== GROTTAN ====================
const MOUTH_W = 3, MOUTH_H = 3.9;
const curve = new THREE.CatmullRomCurve3([
  V(-20, 0, -124), V(-6, 0, -119), V(8, 0, -110), V(14, 0, -96), V(5, 0, -83), V(-10, 0, -76), V(-17, 0, -63), V(-6, 0, -50), V(9, 0, -42), V(9, 0, -27), V(0, 0, -15), V(0, 0, -6), V(0, 0, 0),
], false, 'centripetal');
export const caveLength = curve.getLength();
const SAMPLES = 420;
export const path = [];
for (let i = 0; i <= SAMPLES; i++) {
  const s = i / SAMPLES, p = curve.getPointAt(s), t = curve.getTangentAt(s);
  const wob = smooth(1 - s, 0, 0.06), hall = Math.exp(-(((s - 0.5) / 0.045) ** 2));
  path.push({ s, p, t, r: V(-t.z, 0, t.x), w: MOUTH_W + wob * (0.35 * Math.sin(s * 47) + hall * 4), h: MOUTH_H + wob * (0.7 * Math.sin(s * 31 + 1) + hall * 5) });
}
/** Punkt i grottan: s längs gången (0–1), lat −1..1 mellan väggarna. */
export function cavePoint(s, lat = 0, y = 0) {
  const q = path[Math.round(clamp(s, 0, 1) * SAMPLES)];
  return q.p.clone().addScaledVector(q.r, lat * q.w).setY(y);
}
export function nearestOnPath(x, z) {
  let best = 0, bd = 1e9;
  for (let i = 0; i <= SAMPLES; i++) { const p = path[i].p, d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}

export function buildCave() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x04050a, 0.05);
  const hemi = new THREE.HemisphereLight(0x5a6da8, 0x1a1424, 0.16);
  scene.add(hemi);

  const NA = 20, NF = 8, ring = NA + NF, pos = [], idx = [];
  path.forEach((q, i) => {
    const wob = smooth(1 - q.s, 0, 0.03);
    for (let j = 0; j < ring; j++) {
      let u, y;
      if (j <= NA) { const a = (j / NA) * Math.PI; u = Math.cos(a) * q.w; y = Math.sin(a) * q.h; }
      else { u = -q.w + ((j - NA) / NF) * 2 * q.w; y = 0; }
      const p = q.p.clone().addScaledVector(q.r, u); p.y = y;
      if (j > 0 && j < NA) {
        const n = (0.55 * noise(p.x * 0.55, y * 0.55, p.z * 0.55) + 0.3 * noise(p.x * 1.5, y * 1.5, p.z * 1.5) + 0.12) * wob;
        const k = Math.max(0.2, Math.sin((j / NA) * Math.PI));
        p.addScaledVector(q.r, (u / q.w) * n * k); p.y += (y / q.h) * n * 1.3;
      } else p.y = 0.03 + Math.max(0, noise(p.x * 0.8, 3, p.z * 0.8)) * 0.16 * wob;
      pos.push(p.x, p.y, p.z);
      if (i < SAMPLES) { const a = i * ring + j, b = i * ring + ((j + 1) % ring), c = a + ring, d = b + ring; idx.push(a, c, b, b, c, d); }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const c2 = new THREE.Color(0x6d6488);
  paint(geo, 0x566a96, (c, x, y, z) => { c.lerp(c2, 0.5 + 0.5 * noise(x * 0.2, y * 0.2, z * 0.2)); c.multiplyScalar(0.75 + 0.3 * noise(x * 2, y * 2, z * 2)); if (y < 0.3) c.multiplyScalar(0.75); });
  geo.computeVertexNormals();
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, side: THREE.DoubleSide });
  const walls = new THREE.Mesh(geo, rock); walls.receiveShadow = true; scene.add(walls);
  const cap = new THREE.Mesh(paint(new THREE.IcosahedronGeometry(5.5, 2), 0x4a5068), rock);
  cap.position.copy(path[0].p).addScaledVector(path[0].t, -4.6); scene.add(cap);

  // Droppstenar: alltid längs väggarna så att man inte fastnar
  const cone = paint(new THREE.ConeGeometry(1, 1, 7, 4).translate(0, 0.5, 0), 0x78809c), cp = cone.attributes.position;
  for (let i = 0; i < cp.count; i++) { const y = cp.getY(i), k = 1 + 0.25 * noise(cp.getX(i) * 3, y * 5, cp.getZ(i) * 3); cp.setX(i, cp.getX(i) * k * (1 - 0.35 * Math.sin(y * 3))); cp.setZ(i, cp.getZ(i) * k * (1 - 0.35 * Math.sin(y * 3))); }
  const N = 330, spikes = new THREE.InstancedMesh(cone, rock, N), o = new THREE.Object3D();
  for (let i = 0; i < N; i++) {
    const s = rand(0.02, 0.965), q = path[Math.round(s * SAMPLES)], up = i % 5 < 3, side = rand() < 0.5 ? -1 : 1;
    o.rotation.set(rand(-0.12, 0.12), rand(0, 6), rand(-0.12, 0.12));
    if (up) { const l = rand(-0.85, 0.85); o.position.copy(cavePoint(s, l, q.h * Math.sqrt(1 - l * l) + 0.35)); o.rotation.x += Math.PI; const h = rand(0.5, 1.25) * q.h * 0.27; o.scale.set(rand(0.1, 0.24), h, rand(0.1, 0.24)); }
    else { o.position.copy(cavePoint(s, side * (1 - rand(-0.02, 0.35) / q.w), -0.05)); const r = rand(0.16, 0.36); o.scale.set(r, rand(0.5, 2), r); }
    o.updateMatrix(); spikes.setMatrixAt(i, o.matrix);
  }
  spikes.castShadow = spikes.receiveShadow = true; scene.add(spikes);

  // Svagt lysande svampar: en stilla ledtråd om vart gången går
  const caps = [], stems = [];
  for (let i = 0; i < 34; i++) {
    const s = 0.04 + (i / 34) * 0.88 + rand(-0.01, 0.01), side = rand() < 0.5 ? -1 : 1, q = path[Math.round(s * SAMPLES)];
    for (let k = 0; k < 4; k++) {
      const p = cavePoint(s + rand(-0.003, 0.003), side * (1 - rand(0.2, 0.75) / q.w)), r = rand(0.05, 0.13), h = rand(0.1, 0.34);
      caps.push(new THREE.SphereGeometry(r, 9, 5, 0, 6.3, 0, 1.7).translate(p.x, h, p.z));
      stems.push(new THREE.CylinderGeometry(r * 0.25, r * 0.35, h, 5).translate(p.x, h / 2, p.z));
    }
  }
  const shroomMat = new THREE.MeshBasicMaterial({ color: 0x2f8f92 });
  scene.add(new THREE.Mesh(merge(caps), shroomMat), new THREE.Mesh(merge(stems), new THREE.MeshBasicMaterial({ color: 0x16393f })));

  // Dagsljus som sipprar in från mynningen
  const day = new THREE.PointLight(0xffe2a8, 90, 34, 1.7); day.position.set(0, 2.4, 1.2); scene.add(day);

  // Ljusslingor som tänds när alla blivit vänner
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 8, 6), new THREE.MeshBasicMaterial(), 220), col = new THREE.Color();
  for (let i = 0; i < 220; i++) {
    const s = 0.01 + (i / 220) * 0.97, q = path[Math.round(s * SAMPLES)], sag = Math.abs(Math.sin(i * 0.4)) * 0.5;
    o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.position.copy(cavePoint(s, i % 2 ? 0.62 : -0.62, q.h * 0.58 + sag)); o.updateMatrix();
    bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, col.setHSL((i * 0.13) % 1, 0.9, 0.68));
  }
  bulbs.visible = false; scene.add(bulbs);

  // Damm i lyktans sken
  const dust = new Float32Array(240 * 3); for (let i = 0; i < dust.length; i++) dust[i] = rand(-5, 5);
  for (let i = 0; i < dust.length; i += 3) if (Math.hypot(dust[i], dust[i + 2]) < 1.2) dust[i] += 2.4; // inget damm mitt i ögat
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  const motes = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffd9a0, map: glowTexture(), size: 0.035, transparent: true, opacity: 0.45, depthWrite: false })); motes.frustumCulled = false;
  scene.add(motes);

  return { scene, hemi, day, bulbs, motes, shroomMat };
}

// ==================== ÄNGEN ====================
export const POND = { x: 17, z: 27, r: 7 };
export const FIELD = { x: 0, z: 34, r: 42 };
const hillBack = (R) => (R <= MOUTH_W ? 0 : (R - MOUTH_W) * 0.35 + ((R - MOUTH_W) / 14) ** 2 * 6);
export function groundY(x, z) {
  const d = Math.hypot(x, z), pathFade = smooth(Math.abs(x - trailX(z)), 1, 7);
  let h = (Math.sin(x * 0.11 + 1) * Math.cos(z * 0.09) * 1.3 + 0.5 * Math.sin(x * 0.23 + z * 0.17)) * smooth(d, 5, 22) * (0.35 + 0.65 * pathFade);
  const pd = Math.hypot(x - POND.x, z - POND.z);
  h = lerp(-1.3, h, smooth(pd, POND.r * 0.55, POND.r * 1.5));
  return h + smooth(Math.hypot(x - FIELD.x, z - FIELD.z), 42, 75) * 5;
}
export const trailX = (z) => Math.sin(z * 0.1) * 3.4 * smooth(z, 2, 16);
export const colliders = [];
export function keepInMeadow(p) {
  if (Math.abs(p.x) > MOUTH_W - 0.6) p.z = Math.max(p.z, -hillBack(Math.abs(p.x)) + 1);
  let dx = p.x - FIELD.x, dz = p.z - FIELD.z, d = Math.hypot(dx, dz);
  if (d > FIELD.r) { p.x = FIELD.x + (dx / d) * FIELD.r; p.z = FIELD.z + (dz / d) * FIELD.r; }
  for (const c of colliders) { dx = p.x - c.x; dz = p.z - c.z; d = Math.hypot(dx, dz); if (d < c.r && d > 0.001) { p.x = c.x + (dx / d) * c.r; p.z = c.z + (dz / d) * c.r; } }
}

export function buildMeadow() {
  const scene = new THREE.Scene(), o = new THREE.Object3D(), col = new THREE.Color();
  scene.fog = new THREE.Fog(0xcdeeff, 45, 170);
  scene.add(new THREE.HemisphereLight(0xdff2ff, 0xa6d987, 1.9));
  const sun = new THREE.DirectionalLight(0xfff0cf, 3.1); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 110 });
  scene.add(sun, sun.target);
  const wind = { value: 0 };

  // Himmel
  const sky = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 p; void main(){ float h=max(normalize(p).y,0.); vec3 c=mix(vec3(1.,.9,.84),vec3(.62,.87,1.),smoothstep(0.,.22,h)); c=mix(c,vec3(.27,.62,.96),smoothstep(.2,.95,h));
      float s=max(dot(normalize(p),normalize(vec3(.45,.75,.5))),0.); c+=vec3(1.,.85,.5)*(pow(s,700.)*2.+pow(s,14.)*.22); gl_FragColor=vec4(c,1.); #include <colorspace_fragment>
    }`.replace(' #include', '\n#include') }));
  scene.add(sky);

  // Mark
  const g = new THREE.PlaneGeometry(190, 190, 150, 150).rotateX(-Math.PI / 2).translate(0, 0, 45), gp = g.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), behind = z < -hillBack(Math.abs(x)) - 1.6 && Math.abs(x) < 40;
    gp.setY(i, behind ? -5 : groundY(x, z));
  }
  g.computeVertexNormals();
  const sand = new THREE.Color(0xf2d9a0), lime = new THREE.Color(0xb4e06a);
  paint(g, 0x7fce5e, (c, x, y, z) => {
    c.lerp(lime, 0.5 + 0.5 * noise(x * 0.12, 0, z * 0.12));
    if (z > -3) c.lerp(sand, (1 - smooth(Math.abs(x - trailX(z)) + noise(x, 1, z) * 0.4, 0.8, 1.9)) * (1 - smooth(z, 34, 44)));
    c.lerp(sand, 1 - smooth(Math.hypot(x - POND.x, z - POND.z), POND.r * 0.95, POND.r * 1.15));
  });
  const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); ground.receiveShadow = true; scene.add(ground);

  // Kullen med grottmynningen
  const NA = 44, NR = 24, hp = [], hi = [];
  for (let k = 0; k <= NR; k++) for (let j = 0; j <= NA; j++) {
    const R = MOUTH_W + (k / NR) ** 1.6 * 38, a = -0.12 + (j / NA) * (Math.PI + 0.24), H = MOUTH_H + (R - MOUTH_W) * 0.55, n = k ? noise(Math.cos(a) * R * 0.35, Math.sin(a) * R * 0.35, k) * Math.min(1.5, k * 0.2) : 0;
    hp.push(Math.cos(a) * (R + n * 0.5), Math.sin(a) * H + n * 0.4, -hillBack(R) + n * 0.5 * Math.min(1, k / 4));
    if (k < NR && j < NA) { const q = k * (NA + 1) + j, r = q + NA + 1; hi.push(q, r, q + 1, q + 1, r, r + 1); }
  }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); hg.setIndex(hi);
  const stone = new THREE.Color(0xb9aeb4);
  paint(hg, 0x86cf5f, (c, x, y, z) => { c.lerp(lime, 0.5 + 0.5 * noise(x * 0.2, y * 0.2, z * 0.2)); c.lerp(stone, 1 - smooth(Math.hypot(x, y * 0.8) + noise(x, y, z) * 0.8, 3.6, 5.2)); });
  hg.computeVertexNormals();
  const hill = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, flatShading: true })); hill.receiveShadow = true; scene.add(hill);

  // Rundade stenar runt mynningen
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const boulder = (r) => { const b = new THREE.IcosahedronGeometry(r, 2), p = b.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.2 * noise(p.getX(i) / r * 1.3 + r * 9, p.getY(i) / r * 1.3, p.getZ(i) / r * 1.3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k); } b.computeVertexNormals(); return paint(b, 0xc3b8bd, (c, x, y) => c.multiplyScalar(0.85 + 0.25 * y / r)); };
  const rocks = [];
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI, r = rand(0.55, 0.95); rocks.push(boulder(r).translate(Math.cos(a) * (MOUTH_W + r * 0.72), Math.sin(a) * (MOUTH_H + r * 0.72), rand(-0.1, 0.15))); }
  for (const [x, z, r] of [[-7.5, 13, 1], [22, 38, 1.2], [-20, 30, 1.4], [9, 9, 0.7], [-13, 45, 1]]) { rocks.push(boulder(r).translate(x, groundY(x, z) + r * 0.3, z)); colliders.push({ x, z, r: r + 0.5 }); }
  const rm = new THREE.Mesh(merge(rocks), rockMat); rm.castShadow = rm.receiveShadow = true; scene.add(rm);

  // Kullar i fjärran
  const far = [];
  for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283, d = rand(88, 118), r = rand(18, 32); far.push(paint(new THREE.SphereGeometry(r, 20, 12).scale(1.3, rand(0.45, 0.8), 1).translate(Math.cos(a) * d, -3, 34 + Math.sin(a) * d), [0x93d873, 0xa9e07f, 0x7ccb80][i % 3])); }
  scene.add(new THREE.Mesh(merge(far), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));

  // Fluffiga träd
  const spots = [];
  while (spots.length < 46) {
    const a = rand(0, 6.283), d = spots.length < 14 ? rand(16, 36) : rand(43, 62), x = Math.cos(a) * d, z = FIELD.z + Math.sin(a) * d;
    if (z < -hillBack(Math.abs(x)) + 5 || Math.abs(x - trailX(z)) < 5 || Math.hypot(x - POND.x, z - POND.z) < 10 || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 5) || HOMES.some((h) => Math.hypot(h[0] - x, h[1] - z) < 5)) continue;
    spots.push({ x, z, s: rand(0.8, 1.5) }); colliders.push({ x, z, r: 1 });
  }
  [[0x6cc65a, 0xa9e571], [0xffa6c9, 0xffdbe9], [0x4fbf8b, 0x9fe6b4]].forEach(([lo, hi2], v) => {
    const top = new THREE.Color(hi2), parts = [paint(new THREE.CylinderGeometry(0.17, 0.3, 2.6, 8).translate(0, 1.2, 0), 0xa9775a)];
    for (const [x, y, z, r] of [[0, 3.3, 0, 1.45], [0.95, 2.75, 0.3, 0.95], [-0.9, 2.85, -0.2, 1], [0.1, 2.8, -0.95, 0.9], [-0.1, 2.7, 0.95, 0.9], [0.15, 4.3, 0.1, 0.95]]) {
      const b = new THREE.SphereGeometry(r, 18, 13), p = b.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = 1 + 0.09 * noise(p.getX(i) * 4 + y, p.getY(i) * 4, p.getZ(i) * 4 + v); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
      parts.push(paint(b.translate(x, y, z), lo, (c, X, Y) => c.lerp(top, smooth(Y, 2.1, 4.8))));
    }
    const mine = spots.filter((_, i) => i % 3 === v), m = new THREE.InstancedMesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), mine.length);
    mine.forEach((s, i) => { o.position.set(s.x, groundY(s.x, s.z) - 0.1, s.z); o.rotation.set(0, rand(0, 6), 0); o.scale.setScalar(s.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = m.receiveShadow = true; scene.add(m);
  });

  // Gräs och blommor vajar i vinden
  const sway = (mat) => { mat.onBeforeCompile = (sh) => { sh.uniforms.wind = wind; sh.vertexShader = 'uniform float wind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = instanceMatrix[3].xyz; float sw = sin(wind*1.8 + ip.x*.5 + ip.z*.35) * .16 * position.y * position.y * 2.;
      transformed.x += sw; transformed.z += sw*.5;`); }; return mat; };
  const freeSpot = (R, clear) => { for (;;) { const a = rand(0, 6.283), d = Math.sqrt(rand()) * R, x = Math.cos(a) * d, z = FIELD.z + Math.sin(a) * d; if (z > -hillBack(Math.abs(x)) + 0.6 && Math.hypot(x - POND.x, z - POND.z) > POND.r * 1.1 && (Math.abs(x - trailX(z)) > clear || z > 38)) return [x, z]; } };
  const blades = [];
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28, b = new THREE.BufferGeometry(), w = 0.017, h = 0.17 + 0.15 * hash(i, 1, 2), cx = Math.cos(a) * (0.05 + (i % 3) * 0.05), cz = Math.sin(a) * (0.05 + (i % 3) * 0.05);
    b.setAttribute('position', new THREE.Float32BufferAttribute([cx - w * Math.sin(a), 0, cz + w * Math.cos(a), cx + w * Math.sin(a), 0, cz - w * Math.cos(a), cx * 1.9, h, cz * 1.9], 3));
    b.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); blades.push(paint(b, 0x6fc24f, (c, x, y) => { if (y > 0.1) c.set(0xc4ee7c); })); }
  const GN = 17000, grass = new THREE.InstancedMesh(mergeGeometries(blades), sway(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 })), GN);
  for (let i = 0; i < GN; i++) { const [x, z] = freeSpot(46, 1.6); o.position.set(x, groundY(x, z) - 0.02, z); o.rotation.set(0, rand(0, 6), 0); o.scale.setScalar(rand(0.7, 1.5)); o.updateMatrix(); grass.setMatrixAt(i, o.matrix); }
  grass.receiveShadow = true; scene.add(grass);
  for (const [i, c] of [0xff7fae, 0xffffff, 0xffd34d, 0xb18bff, 0xff9d5c, 0x7cc4ff].entries()) {
    const parts = [paint(new THREE.CylinderGeometry(0.012, 0.016, 0.4, 4).translate(0, 0.2, 0), 0x5fae45), paint(new THREE.SphereGeometry(0.045, 8, 6).scale(1, 0.7, 1).translate(0, 0.42, 0), i === 2 ? 0xff9d3c : 0xffd94a)];
    for (let k = 0; k < 5 + (i % 2); k++) { const a = (k / (5 + (i % 2))) * 6.283; parts.push(paint(new THREE.SphereGeometry(0.055, 7, 5).scale(1.2, 0.35, 0.8).rotateY(-a).translate(Math.cos(a) * 0.08, 0.41, Math.sin(a) * 0.08), c)); }
    const m = new THREE.InstancedMesh(merge(parts), sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })), 260);
    let cx = 0, cz = 0;
    for (let n = 0; n < 260; n++) { // i små ruggar
      if (n % 9 === 0) [cx, cz] = freeSpot(42, 2.6);
      const x = cx + rand(-1.1, 1.1), z = cz + rand(-1.1, 1.1); o.position.set(x, groundY(x, z) - 0.03, z); o.rotation.set(rand(-0.15, 0.15), rand(0, 6), rand(-0.15, 0.15)); o.scale.setScalar(rand(0.8, 1.5)); o.updateMatrix(); m.setMatrixAt(n, o.matrix);
    }
    m.receiveShadow = true; scene.add(m);
  }

  // Damm med näckrosor
  const water = new THREE.Mesh(new THREE.CircleGeometry(POND.r * 1.15, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x74d3f2, roughness: 0.12, transparent: true, opacity: 0.82 }));
  water.position.set(POND.x, -0.42, POND.z); water.receiveShadow = true; scene.add(water);
  colliders.push({ x: POND.x, z: POND.z, r: POND.r * 0.98 });
  const pads = [];
  for (let i = 0; i < 9; i++) { const a = rand(0, 6.28), d = rand(1, 5), x = POND.x + Math.cos(a) * d, z = POND.z + Math.sin(a) * d; pads.push(paint(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 16, 1, false, a, 5.6).translate(x, -0.39, z), 0x62bd58)); if (i % 2) pads.push(paint(new THREE.IcosahedronGeometry(0.16, 0).translate(x, -0.27, z), 0xffb3d1)); }
  scene.add(new THREE.Mesh(merge(pads), rockMat));

  // Rekvisita vid djurens favoritplatser
  const props = [], put = (h, dx, dz, geo, c, y = 0) => { const x = HOMES[h][0] + dx, z = HOMES[h][1] + dz; props.push(paint(geo.translate(x, groundY(x, z) + y, z), c)); };
  put(1, 1.5, 0.3, new THREE.SphereGeometry(0.42, 16, 12).scale(1, 0.9, 1), 0xe9a13b, 0.3); // honungsburk
  put(1, 1.5, 0.3, new THREE.CylinderGeometry(0.33, 0.33, 0.13, 16), 0xfff0c9, 0.7);
  put(3, 0, 0, new THREE.CylinderGeometry(0.62, 0.78, 0.8, 14), 0xb98a63, 0.3); // ugglans stubbe
  put(3, 0, 0, new THREE.CylinderGeometry(0.58, 0.6, 0.04, 14), 0xf0d3a3, 0.72);
  put(5, -1.4, -0.7, new THREE.CylinderGeometry(0.22, 0.32, 1.5, 12), 0xfff3e2, 0.7); // jättesvamp
  put(5, -1.4, -0.7, new THREE.SphereGeometry(1.15, 22, 10, 0, 6.3, 0, 1.6).scale(1, 0.75, 1), 0xff6f74, 1.35);
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.3 + (i % 3) * 0.33; put(5, -1.4 + Math.cos(a) * r, -0.7 + Math.sin(a) * r, new THREE.SphereGeometry(0.11, 8, 6), 0xffffff, 1.35 + 0.84 * Math.sqrt(1 - (r / 1.15) ** 2)); }
  put(4, 0, 0, new THREE.CylinderGeometry(1.35, 1.35, 0.1, 28), 0xffb3cb, 0.03); // kattens kudde
  put(4, 0, 0, new THREE.TorusGeometry(1.3, 0.13, 10, 32).rotateX(Math.PI / 2), 0xff8fb1, 0.08);
  const pm = new THREE.Mesh(merge(props), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })); pm.castShadow = pm.receiveShadow = true; scene.add(pm);
  colliders.push({ x: HOMES[3][0], z: HOMES[3][1], r: 1.1 }, { x: HOMES[5][0] - 1.4, z: HOMES[5][1] - 0.7, r: 0.8 });

  // Moln
  const clouds = new THREE.Group(), cm = new THREE.MeshStandardMaterial({ color: 0xf2f4ff, roughness: 1, emissive: 0xe6e9ff, emissiveIntensity: 0.55, fog: false });
  for (let i = 0; i < 13; i++) {
    const bits = []; for (let k = 0; k < 6; k++) bits.push(new THREE.SphereGeometry(rand(3, 5.5) * (1 - Math.abs(k - 2.5) * 0.15), 14, 10).scale(1, 0.95, 1).translate((k - 2.5) * 3, rand(-0.6, 1.6), rand(-1.5, 1.5)));
    const c = new THREE.Mesh(merge(bits), cm), a = (i / 13) * 6.283, d = rand(85, 150); c.position.set(Math.cos(a) * d, rand(42, 68), 34 + Math.sin(a) * d); c.rotation.y = -a + Math.PI / 2; clouds.add(c);
  }
  scene.add(clouds);

  // Regnbåge (syns i finalen)
  const rainbow = new THREE.Mesh(new THREE.RingGeometry(58, 72, 80, 1, 0, Math.PI), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { a: { value: 0 } },
    vertexShader: 'varying float r; void main(){ r=(length(position.xy)-58.)/14.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float a; varying float r; void main(){ vec3 c=clamp(abs(fract((1.-r)*.8+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.); gl_FragColor=vec4(mix(c,vec3(1.),.35), a*smoothstep(0.,.12,r)*smoothstep(1.,.88,r)); }' }));
  rainbow.position.set(0, -4, 122); rainbow.visible = false; scene.add(rainbow);

  // Fjärilar
  const wing = new THREE.CircleGeometry(0.13, 10).scale(0.8, 1.15, 1).rotateX(-Math.PI / 2).translate(0.1, 0, 0), flies = [];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.MeshBasicMaterial({ color: [0xff8ab5, 0xffc94d, 0x8fb8ff, 0xffffff, 0xc79bff][i % 5], side: THREE.DoubleSide }), b = new THREE.Group(), l = new THREE.Mesh(wing, m), r = new THREE.Mesh(wing, m), rp = new THREE.Group();
    rp.scale.x = -1; rp.add(r); b.add(l, rp); const [x, z] = i < 6 ? [rand(-5, 5), rand(4, 14)] : freeSpot(34, 0); b.userData = { x, z, l, r, k: rand(0, 50), v: rand(0.35, 0.7) }; flies.push(b); scene.add(b);
  }

  // Ljusstrålar in i mynningen
  const rays = new THREE.Group();
  const rayMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { a: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float a; varying vec2 u; void main(){ gl_FragColor=vec4(1.,.86,.58, a*.13*pow(1.-u.y,1.4)*smoothstep(0.,.3,u.x)*smoothstep(1.,.7,u.x)*smoothstep(0.,.08,u.y)); }' });
  for (let i = 0; i < 7; i++) { const r = new THREE.Mesh(new THREE.PlaneGeometry(rand(0.7, 1.6), 13).translate(0, 6.5, 0).rotateX(-Math.PI / 2), rayMat); r.position.set(-2.1 + i * 0.7, rand(1.8, 3.3), 0.4); r.rotation.set(-0.17, rand(-0.09, 0.09), rand(-0.9, 0.9), 'YXZ'); rays.add(r); }
  scene.add(rays);

  return { scene, sun, sky, clouds, rainbow, rayMat, rays, wind,
    update(dt, t, p) {
      wind.value = t; clouds.rotation.y = 0; clouds.children.forEach((c, i) => { c.position.x += dt * (0.4 + (i % 3) * 0.2); if (c.position.x > 160) c.position.x = -160; });
      sky.position.set(p.x, 0, p.z); // solen följer med så att skuggorna alltid räcker
      sun.target.position.set(Math.round(p.x), 0, Math.round(p.z)); sun.position.copy(sun.target.position).add(V(27, 45, 30));
      for (const b of flies) { const u = b.userData, k = t * u.v + u.k, x = u.x + Math.sin(k) * 2.6 + Math.sin(k * 2.3), z = u.z + Math.cos(k * 0.8) * 2.6; b.position.set(x, Math.max(groundY(x, z), -0.4) + 1.1 + Math.sin(k * 3) * 0.35, z); b.rotation.y = k; const f = Math.sin(t * 17 + u.k) * 1.1; u.l.rotation.z = f; u.r.rotation.z = f; }
    } };
}

// Djurens hemplatser: kanin, björn, räv, uggla, katt, igelkott
export const HOMES = [[2.3, 10], [-9, 23], [9.5, 17], [-4.5, 37], [9, 41], [-17, 13]];
