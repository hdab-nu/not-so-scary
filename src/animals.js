import * as THREE from 'three';
import { groundY, HOMES, keepInMeadow, lerp, clamp, trailX } from './world.js';

// face: ikon i HUD · eye: samma ögonfärg i grottan som på ängen (ledtråden!)
// heard: textremsa i grottan · says: vad djuret säger när man klappar det
export const KINDS = [
  { id: 'rabbit', name: 'Skutt', face: '🐰', eye: 0xff8fa8, fur: 0xfaf3ea, belly: 0xffffff, size: 0.85, spot: 0.79, side: 1, y: 0.75, heard: 'dunk … dunk … dunk', says: 'Dunk dunk! Det var bara mina tassar. Jag övar på att studsa!' },
  { id: 'bear', name: 'Bruno', face: '🐻', eye: 0xffa63d, fur: 0xb67a4b, belly: 0xf0d2a4, size: 1.4, spot: 0.15, side: -1, y: 1.7, heard: 'grrrrrrrrr …', says: 'Hörde du morret? Det var min mage. Jag var så sugen på honung!' },
  { id: 'fox', name: 'Rufsa', face: '🦊', eye: 0xc6ff4a, fur: 0xf5853a, belly: 0xfff4e4, size: 0.95, spot: 0.645, side: 1, y: 0.95, heard: 'aoooooooouuu …', says: 'Det var inget yl. Jag sjöng! Ekot i grottan är så fint.' },
  { id: 'owl', name: 'Ofelia', face: '🦉', eye: 0xffe14a, fur: 0xa98fc4, belly: 0xf1e6fa, size: 0.85, spot: 0.4, side: -1, y: 2.7, heard: 'hoo … hoo-hoooooo', says: 'Hoo-hoo betyder hej på uggliska. Du svarade aldrig!' },
  { id: 'cat', name: 'Misse', face: '🐱', eye: 0x63ffb8, fur: 0x8f9cb5, belly: 0xffffff, size: 0.88, spot: 0.72, side: -1, y: 1.3, heard: 'hhhhsssssss …', says: 'Jag fräste inte! Jag nös. Och sen spann jag, för du verkade snäll.' },
  { id: 'hedgehog', name: 'Taggen', face: '🦔', eye: 0xff6a4a, fur: 0xf0d3ae, belly: 0xfff0db, size: 0.68, spot: 0.27, side: 1, y: 0.5, heard: 'skrap … skrap … skrap', says: 'Skrap skrap! Jag letade efter min snuttefilt. Den låg här ute!' },
];

const FUR_LAYERS = 12, sphere = new THREE.SphereGeometry(1, 26, 18);

/** Mjukisdjur av runda former med päls i lager. */
function buildPlush(k, furry = true) {
  const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), ears = [], arms = [], mats = [], shade = { value: 1 };
  g.add(body); body.add(head); head.position.set(0, 1.02, 0.08);
  const cache = {};
  function mat(color, layered, rough = 1) {
    const key = color + '|' + layered + rough; if (cache[key]) return cache[key];
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough });
    m.onBeforeCompile = (s) => {
      s.uniforms.uShade = shade;
      s.fragmentShader = 'uniform float uShade; varying float vL; varying vec3 vO;\nfloat h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z);} \n' + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          ${layered ? 'vec3 c=vO*46.; float r=h3(floor(c)+50.); if(vL>.01 && (r<vL*.92 || length(fract(c)-.5)>.66*(1.08-vL))) discard; diffuseColor.rgb*=mix(.72,1.13,vL);' : ''}`)
        .replace('#include <opaque_fragment>', `float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.5);
          outgoingLight=(outgoingLight+diffuseColor.rgb*rim*${rough < 0.5 ? '0.' : '.45'})*uShade;\n#include <opaque_fragment>`);
      s.vertexShader = 'varying float vL; varying vec3 vO;\n' + (layered ? 'attribute float aL; uniform float uLen;\n' : '') + s.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n vO=position; vL=0.;
          ${layered ? 'vL=aL; transformed+=(normal*aL+vec3(0.,-.45,0.)*aL*aL)*uLen;' : ''}`);
      if (layered) s.uniforms.uLen = { value: 0.075 / k.size ** 0.4 };
    };
    m.customProgramCacheKey = () => 'plush' + layered + (rough < 0.5);
    mats.push(m); return (cache[key] = m);
  }
  function ball(parent, color, x, y, z, sx, sy = sx, sz = sx, { fur = furry, rough = 1, rot } = {}) {
    const geo = sphere.clone().scale(sx, sy, sz), m = new THREE.Mesh(geo, mat(color, false, rough)); m.position.set(x, y, z); if (rot) m.rotation.set(...rot);
    m.castShadow = true; m.receiveShadow = true; parent.add(m);
    if (fur) {
      const ig = new THREE.InstancedBufferGeometry(); ig.index = geo.index; ig.attributes.position = geo.attributes.position; ig.attributes.normal = geo.attributes.normal; ig.instanceCount = FUR_LAYERS;
      ig.setAttribute('aL', new THREE.InstancedBufferAttribute(Float32Array.from({ length: FUR_LAYERS }, (_, i) => (i + 1) / FUR_LAYERS), 1));
      const f = new THREE.Mesh(ig, mat(color, true)); f.receiveShadow = true; f.userData.fur = true; m.add(f);
    }
    return m;
  }
  const NF = { fur: false }, id = k.id, dark = new THREE.Color(k.fur).multiplyScalar(0.72).getHex();

  ball(body, k.fur, 0, 0.44, 0, 0.44, 0.47, 0.4);
  ball(body, k.belly, 0, 0.42, 0.13, 0.31, 0.36, 0.31);
  ball(head, k.fur, 0, 0, 0, 0.46, 0.41, 0.41);
  for (const s of [-1, 1]) {
    // ögon: stora, blanka, med färgad iris
    const eye = new THREE.Group(); eye.position.set(s * 0.19, 0.05, 0.36); eye.rotation.y = s * 0.32; head.add(eye);
    const big = id === 'owl' ? 1.25 : 1;
    if (id === 'owl') ball(eye, 0xffffff, 0, 0, -0.03, 0.18, 0.18, 0.06, NF);
    ball(eye, k.eye, 0, 0, 0, 0.098 * big, 0.11 * big, 0.05, { fur: false, rough: 0.25 });
    ball(eye, 0x1c1220, 0, 0, 0.016, 0.079 * big, 0.092 * big, 0.045, { fur: false, rough: 0.12 });
    ball(eye, 0xffffff, 0.026, 0.036, 0.052, 0.026, 0.028, 0.013, NF);
    ball(eye, 0xffffff, -0.026, -0.032, 0.052, 0.013, 0.013, 0.01, NF);
    (g.userData.eyes ||= []).push(eye);
    ball(head, 0xff9fb0, s * 0.31, -0.1, 0.285, 0.075, 0.05, 0.035, { fur: false, rot: [0, s * 0.8, 0] });
    // fötter
    ball(body, id === 'owl' ? 0xffb347 : k.fur, s * 0.21, 0.07, 0.3, 0.13, 0.1, 0.19, { fur: furry && id !== 'owl' });
    if (id !== 'owl') ball(body, 0xffb9c4, s * 0.21, 0.08, 0.475, 0.065, 0.06, 0.03, NF);
    // armar / vingar
    const arm = new THREE.Group(); arm.position.set(s * 0.36, 0.66, 0.08); body.add(arm); arms.push(arm);
    if (id === 'owl') ball(arm, dark, s * 0.08, -0.2, -0.02, 0.1, 0.33, 0.24);
    else ball(arm, id === 'fox' ? 0x5b3a33 : k.fur, s * 0.05, -0.16, 0.09, 0.105, 0.21, 0.115, { rot: [-0.45, 0, s * 0.2] });
    // öron
    const ear = new THREE.Group(); head.add(ear); ears.push(ear);
    if (id === 'rabbit') { ear.position.set(s * 0.17, 0.33, -0.02); ear.rotation.z = -s * 0.16; ball(ear, k.fur, 0, 0.32, 0, 0.115, 0.37, 0.075); ball(ear, 0xffb6c6, 0, 0.32, 0.062, 0.062, 0.27, 0.04, NF); }
    if (id === 'bear') { ear.position.set(s * 0.33, 0.31, -0.02); ball(ear, k.fur, 0, 0, 0, 0.145, 0.145, 0.09); ball(ear, k.belly, 0, 0, 0.09, 0.085, 0.085, 0.04, NF); }
    if (id === 'hedgehog') { ear.position.set(s * 0.36, 0.22, 0.12); ball(ear, 0xe0b48c, 0, 0, 0, 0.09, 0.09, 0.05, NF); }
    if (id === 'fox' || id === 'cat') {
      const f = id === 'fox' ? 1.25 : 1; ear.position.set(s * 0.27, 0.27, 0); ear.rotation.z = -s * 0.32;
      const c = (r, h, col, z) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18).scale(1, 1, 0.55).translate(0, h / 2, z), mat(col, false)); m.castShadow = true; ear.add(m); };
      c(0.165, 0.34 * f, k.fur, 0); c(0.1, 0.24 * f, 0xffc3cd, 0.045);
    }
    if (id === 'owl') { ear.position.set(s * 0.27, 0.3, 0.05); ear.rotation.z = -s * 0.6; const m = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 12).translate(0, 0.13, 0), mat(dark, false)); m.castShadow = true; ear.add(m); }
    if (id === 'fox') ball(head, k.belly, s * 0.24, -0.15, 0.2, 0.2, 0.16, 0.18);
  }
  // nos och mun
  if (id === 'owl') { const b = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.17, 12).rotateX(2.6), mat(0xffa53a, false, 0.6)); b.position.set(0, -0.06, 0.45); head.add(b); }
  else {
    const long = id === 'fox' ? 0.12 : id === 'hedgehog' ? 0.1 : 0;
    ball(head, k.belly, 0, -0.12, 0.33 + long * 0.5, 0.17, 0.125, 0.13 + long, { fur: furry && id !== 'hedgehog' && id !== 'fox' });
    ball(head, id === 'rabbit' || id === 'cat' ? 0xff8fa5 : 0x38232c, 0, -0.06, 0.475 + long * 1.35, 0.052, 0.04, 0.035, { fur: false, rough: 0.3 });
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.011, 6, 14, Math.PI).rotateZ(Math.PI), mat(0x5d3642, false)); smile.position.set(0, -0.115, 0.505 + long * 1.2); head.add(smile);
  }
  // svans
  const tail = new THREE.Group(); tail.position.set(0, 0.28, -0.36); body.add(tail);
  if (id === 'rabbit') ball(tail, 0xffffff, 0, 0, -0.06, 0.15);
  if (id === 'bear') ball(tail, k.fur, 0, 0, -0.03, 0.1);
  if (id === 'fox') { ball(tail, k.fur, 0, 0.18, -0.26, 0.17, 0.33, 0.17, { rot: [-0.7, 0, 0] }); ball(tail, 0xfff4e4, 0, 0.44, -0.46, 0.125, 0.18, 0.125, { rot: [-0.6, 0, 0] }); }
  if (id === 'cat') for (let i = 0; i < 6; i++) ball(tail, i > 4 ? 0xffffff : k.fur, Math.sin(i * 0.7) * 0.08, i * 0.14, -0.06 - Math.sin(i * 0.6) * 0.17, 0.075, 0.11, 0.075);
  if (id === 'cat') for (const s of [-1, 0, 1]) ball(head, dark, s * 0.11, 0.33 - Math.abs(s) * 0.02, 0.2, 0.026, 0.05, 0.1, NF);
  if (id === 'hedgehog') {
    const n = 230, sp = new THREE.InstancedMesh(new THREE.ConeGeometry(0.036, 0.25, 5).translate(0, 0.1, 0), mat(0x8a6650, false), n * 2), o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
    let c = 0;
    for (const [y0, rx, ry, rz, zMax] of [[0.46, 0.44, 0.47, 0.4, 0.1], [1.02, 0.46, 0.41, 0.41, 0.25]]) for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996, d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      if (d.z > zMax + y * 0.12 || (y < -0.75)) continue;
      o.position.set(d.x * rx, y0 + d.y * ry, d.z * rz + (y0 > 1 ? 0.08 : 0)); d.z -= 0.35; o.quaternion.setFromUnitVectors(up, d.normalize()); o.updateMatrix(); sp.setMatrixAt(c++, o.matrix);
    }
    sp.count = c; sp.castShadow = true; body.add(sp);
  }
  g.scale.setScalar(k.size);
  return { g, body, head, ears, arms, tail, shade };
}

export class Animal {
  constructor(k, i, scene) {
    Object.assign(this, buildPlush(k), { k, i, t: i * 3.7, friend: false, happy: 0, hop: 0, dance: 0, goal: null, visible: true, yaw: 0 });
    this.furs = []; this.g.traverse((m) => m.userData.fur && this.furs.push(m));
    this.home = new THREE.Vector3(HOMES[i][0], 0, HOMES[i][1]); this.reset(); scene.add(this.g);
  }
  reset() {
    this.friend = false; this.happy = 0; this.goal = null; this.shade.value = 1; this.g.visible = true; this.runner = false;
    this.g.position.copy(this.home); this.yaw = Math.atan2(-this.home.x, -2 - this.home.z); this.settle();
  }
  settle() { const p = this.g.position; p.y = p.z < 0.5 && Math.abs(p.x) < 4 ? 0.03 : groundY(p.x, p.z); if (this.k.id === 'owl' && p.distanceTo(new THREE.Vector3(this.home.x, p.y, this.home.z)) < 0.7) p.y += 0.74; }
  get top() { return this.g.position.clone().setY(this.g.position.y + this.k.size * (this.k.id === 'rabbit' ? 2.1 : 1.7)); }

  update(dt, player, friendsBefore, dancing) {
    this.t += dt; this.happy = Math.max(0, this.happy - dt);
    const p = this.g.position, dx = player.x - p.x, dz = player.z - p.z, dist = Math.hypot(dx, dz), t = this.t;
    let tx = null, tz, speed = 3.4;
    if (this.goal) { tx = this.goal.x; tz = this.goal.z; speed = 5; if (Math.hypot(tx - p.x, tz - p.z) < 0.3) { this.goal = null; tx = null; } }
    else if (dancing) { const a = (this.i / 6) * 6.283 + dancing.t * 0.35; tx = dancing.x + Math.cos(a) * 4.3; tz = dancing.z + Math.sin(a) * 4.3; }
    else if (this.friend && this.happy <= 0 && player.z > 1) { // följ efter i ett litet tåg
      const want = 2.6 + friendsBefore * 1.15; if (dist > want + 0.8) { tx = player.x - (dx / dist) * want; tz = player.z - (dz / dist) * want; speed = clamp(dist * 0.95, 2.5, 7.5); }
    }
    let moving = false;
    if (tx !== null) {
      const ex = tx - p.x, ez = tz - p.z, e = Math.hypot(ex, ez);
      if (e > 0.12) { moving = e > 0.25; const s = Math.min(speed * dt, e); p.x += (ex / e) * s; p.z += (ez / e) * s; this.face(Math.atan2(ex, ez), dt * 9); if (!this.runner) keepInMeadow(p); }
    }
    if ((!moving && dist < 14) || (dancing && !moving)) this.face(Math.atan2(dx, dz), dt * 4);
    const b = this.g; this.settle();

    // rörelser: hopp, andning, viftande öron
    const jumpy = moving || dancing || this.happy > 0;
    this.hop = jumpy ? this.hop + dt * (moving ? 11 : 9) : this.hop + (Math.ceil(this.hop / Math.PI - 0.001) * Math.PI - this.hop) * Math.min(1, dt * 9);
    const j = Math.abs(Math.sin(this.hop)), sq = jumpy ? (1 - j) * 0.13 : 0, br = Math.sin(t * 2.3) * 0.013;
    this.body.position.y = j * (moving ? 0.3 : 0.38);
    this.body.scale.set(1 + sq * 0.7 - br, 1 - sq + br, 1 + sq * 0.7 - br);
    this.body.rotation.z = dancing ? Math.sin(dancing.t * 5.86) * 0.16 : 0;
    const look = dist < 9 ? clamp((1.55 + player.y - p.y - this.k.size) * 0.3, -0.35, 0.4) : 0;
    this.head.rotation.x = lerp(this.head.rotation.x, -look, dt * 4);
    this.head.rotation.z = Math.sin(t * 0.9) * 0.07 + (this.happy > 0 ? Math.sin(t * 9) * 0.13 : 0);
    this.ears.forEach((e, i) => { e.rotation.x = -j * 0.35 + Math.max(0, Math.sin(t * 1.3 + i * 2) - 0.93) * 3; });
    this.arms.forEach((a, i) => { const s = i ? 1 : -1, up = this.happy > 0 || dancing ? 1.7 + Math.sin(t * 14) * 0.35 : Math.sin(t * 2.3) * 0.04; a.rotation.z = lerp(a.rotation.z, s * up, dt * 9); });
    this.tail.rotation.y = Math.sin(t * (this.friend ? 9 : 3)) * (this.friend ? 0.5 : 0.22);
    const blink = t % 4.3 < 0.13 || this.happy > 0 ? 0.13 : 1; // blundar av lycka när man klappar
    for (const e of this.g.userData.eyes) e.scale.y = lerp(e.scale.y, blink, Math.min(1, dt * 25));
    b.rotation.y = this.yaw;
    const near = dist < 22; for (const f of this.furs) f.visible = near;
    return moving;
  }
  face(a, k) { let d = a - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, k); }
}

// ==================== ÖGON I MÖRKRET ====================
export class Eyes {
  constructor(scene, glow) {
    this.g = new THREE.Group(); this.open = 0; this.want = 0; this.blink = Math.random() * 4; this.active = false;
    this.iris = new THREE.MeshBasicMaterial({ fog: false }); this.halo = new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true });
    const black = new THREE.MeshBasicMaterial({ color: 0x050308, fog: false }); this.parts = [];
    for (const s of [-1, 1]) {
      const e = new THREE.Group(); e.position.x = s * 0.17;
      const i = new THREE.Mesh(sphere, this.iris); i.scale.set(0.1, 0.105, 0.04);
      const p = new THREE.Mesh(sphere, black); p.scale.set(0.034, 0.075, 0.02); p.position.z = 0.035;
      const h = new THREE.Sprite(this.halo); h.scale.setScalar(0.62);
      e.add(i, p, h); this.g.add(e); this.parts.push({ e, p, h });
    }
    this.g.visible = false; scene.add(this.g);
  }
  show(pos, color, size = 1) { this.g.position.copy(pos); this.iris.color.set(color); this.halo.color.set(color); this.g.scale.setScalar(size); this.want = 1; this.active = true; this.age = 0; this.g.visible = true; }
  hide() { this.want = 0; }
  update(dt, cam) {
    if (!this.active) return;
    this.age += dt; this.blink -= dt; if (this.blink < -0.14) this.blink = 1.2 + Math.random() * 4;
    this.open += ((this.blink < 0 ? 0 : this.want) - this.open) * Math.min(1, dt * (this.want ? 14 : 20));
    this.g.lookAt(cam); this.g.rotateZ(Math.sin(this.age * 0.8) * 0.13);
    this.halo.opacity = 0.42 * this.open;
    for (const q of this.parts) { q.e.scale.y = Math.max(0.02, this.open); q.h.scale.y = 0.62; }
    if (!this.want && this.open < 0.03) { this.active = false; this.g.visible = false; }
  }
}
