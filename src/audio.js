// Allt ljud syntetiseras här, inga ljudfiler.
// Varje djur har EN röst med två lägen: `scary` (grottan) och gullig (ängen).

let ctx, master, caveBus, happyBus, voiceBus, reverb, wet, noiseBuf, brownBuf, partyBus;
let muted = false, heartTimer = 0, dripTimer = 1, birdTimer = 1;
let meadow = 0, inited = false;

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);

export function initAudio() {
  if (inited) { ctx.resume(); return; }
  inited = true;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  master = gain(0.85); master.connect(comp); comp.connect(ctx.destination);
  caveBus = gain(1); caveBus.connect(master);
  happyBus = gain(0); happyBus.connect(master);
  partyBus = gain(0); partyBus.connect(happyBus);
  voiceBus = gain(1); voiceBus.connect(master);

  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  brownBuf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const w = noiseBuf.getChannelData(0), b = brownBuf.getChannelData(0);
  for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
  let last = 0;
  for (let i = 0; i < b.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }

  // Grotteko
  reverb = ctx.createConvolver();
  const len = ctx.sampleRate * 3.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
  }
  reverb.buffer = ir;
  wet = gain(0.5); reverb.connect(wet); wet.connect(master);

  drone();
  setInterval(schedule, 40);
}

export function toggleMute() {
  muted = !muted;
  if (inited) master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.05);
  return muted;
}
export function suspendAudio() { if (inited) ctx.suspend(); }

function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
function filter(type, f, q = 1) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }

function drone() {
  const lp = filter('lowpass', 140, 3), g = gain(0.13);
  for (const f of [41.2, 41.7, 61.9, 87.6]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const og = gain(f > 80 ? 0.22 : 0.5); o.connect(og); og.connect(lp); o.start();
  }
  const lfo = ctx.createOscillator(), lg = gain(60); lfo.frequency.value = 0.07; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
  lp.connect(g); g.connect(caveBus);
  // Vind i gångarna
  const s = ctx.createBufferSource(); s.buffer = brownBuf; s.loop = true;
  const bp = filter('bandpass', 380, 5), wg = gain(0.5);
  const l2 = ctx.createOscillator(), l2g = gain(170); l2.frequency.value = 0.11; l2.connect(l2g); l2g.connect(bp.frequency); l2.start();
  s.connect(bp); bp.connect(wg); wg.connect(caveBus); s.start();
}

// ---------- byggstenar ----------
function tone(out, t, { type = 'sine', f = [440], dur = 0.3, vol = 0.3, a = 0.01, vib = 0, vibHz = 6 }) {
  const o = ctx.createOscillator(), g = gain(0);
  o.type = type;
  o.frequency.setValueAtTime(f[0], t);
  for (let i = 1; i < f.length; i++) o.frequency.exponentialRampToValueAtTime(f[i], t + (dur * i) / (f.length - 1));
  if (vib) { const l = ctx.createOscillator(), lg = gain(vib); l.frequency.value = vibHz; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.1); }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
}
function noise(out, t, { dur = 0.2, vol = 0.3, type = 'bandpass', f = [1000], q = 1, a = 0.005 }) {
  const s = ctx.createBufferSource(), bf = filter(type, f[0], q), g = gain(0);
  s.buffer = noiseBuf; s.loop = true;
  bf.frequency.setValueAtTime(f[0], t);
  if (f[1]) bf.frequency.exponentialRampToValueAtTime(f[1], t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(bf); bf.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function place(pos, scary) {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = scary ? 7 : 4; p.rolloffFactor = 1;
  p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
  p.connect(voiceBus);
  if (scary) { const s = gain(0.9); p.connect(s); s.connect(reverb); }
  return p;
}
function rumble(out, t, dur, hz, f, vol) { // kurr/morr: brus och såg som pulsar
  const g = gain(0), am = gain(0.5), lp = filter('lowpass', f, 2);
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz * 2.6;
  const n = ctx.createBufferSource(); n.buffer = brownBuf; n.loop = true;
  const l = ctx.createOscillator(), lg = gain(0.5); l.frequency.value = hz; l.connect(lg); lg.connect(am.gain);
  const og = gain(0.35); o.connect(og); og.connect(lp); n.connect(lp); lp.connect(am); am.connect(g); g.connect(out);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  for (const x of [o, n, l]) { x.start(t); x.stop(t + dur + 0.05); }
}

// ---------- djurens röster ----------
const VOICES = {
  bear(o, t, s) {
    if (s) { rumble(o, t, 2.4, 21, 420, 1.3); rumble(o, t + 1.7, 1.8, 17, 300, 1); }
    else { rumble(o, t, 0.7, 24, 600, 0.3); tone(o, t + 0.1, { type: 'triangle', f: [170, 250, 190], dur: 0.7, vol: 0.4, a: 0.1 }); }
  },
  rabbit(o, t, s) {
    if (s) for (const d of [0, 0.42, 1.2, 1.62]) { tone(o, t + d, { f: [95, 38], dur: 0.4, vol: 1.2 }); noise(o, t + d, { type: 'lowpass', f: [300], dur: 0.12, vol: 0.5 }); }
    else { for (const d of [0, 0.12]) tone(o, t + d, { f: [160, 90], dur: 0.1, vol: 0.35 }); tone(o, t + 0.28, { f: [950, 1400], dur: 0.12, vol: 0.16 }); tone(o, t + 0.44, { f: [1100, 1650], dur: 0.14, vol: 0.16 }); }
  },
  fox(o, t, s) {
    if (s) { tone(o, t, { type: 'triangle', f: [170, 400, 430, 390, 210], dur: 3.2, vol: 0.5, a: 0.5, vib: 6, vibHz: 5 }); tone(o, t + 0.03, { type: 'sawtooth', f: [171, 402, 434, 391, 209], dur: 3.2, vol: 0.05, a: 0.6 }); }
    else for (const d of [0, 0.2, 0.42]) tone(o, t + d, { type: 'triangle', f: [560, 980, 620], dur: 0.15, vol: 0.32 });
  },
  owl(o, t, s) {
    const k = s ? 1 : 2, v = s ? 0.7 : 0.35;
    for (const [d, l] of s ? [[0, 0.5], [0.8, 0.35], [1.25, 1.3]] : [[0, 0.2], [0.27, 0.4]]) { tone(o, t + d, { f: [225 * k, 250 * k, 205 * k], dur: l, vol: v, a: 0.07 }); noise(o, t + d, { f: [260 * k], q: 6, dur: l, vol: v * 0.4, a: 0.06 }); }
  },
  cat(o, t, s) {
    if (s) { noise(o, t, { type: 'highpass', f: [3800, 2200], dur: 1.5, vol: 0.3, a: 0.12 }); rumble(o, t, 1.8, 26, 700, 0.7); }
    else {
      const bp = filter('bandpass', 1100, 2); bp.connect(o);
      bp.frequency.setValueAtTime(900, t); bp.frequency.linearRampToValueAtTime(2000, t + 0.22); bp.frequency.linearRampToValueAtTime(800, t + 0.6);
      tone(bp, t, { type: 'sawtooth', f: [520, 780, 720, 500], dur: 0.62, vol: 0.42, a: 0.07 });
      rumble(o, t + 0.6, 1.5, 25, 500, 0.4);
    }
  },
  hedgehog(o, t, s) {
    if (s) for (let i = 0; i < 9; i++) noise(o, t + i * 0.21 + rnd(0, 0.07), { f: [rnd(1300, 2600), 700], q: 5, dur: 0.17, vol: 0.9 });
    else { for (const d of [0, 0.13, 0.26]) noise(o, t + d, { f: [2400], q: 3, dur: 0.07, vol: 0.35 }); tone(o, t + 0.5, { f: [1300, 1900, 900], dur: 0.17, vol: 0.2 }); noise(o, t + 0.5, { f: [4200], dur: 0.15, vol: 0.2 }); }
  },
};
export function voice(kind, scary, pos) {
  if (!inited) return;
  VOICES[kind](place(pos, scary), ctx.currentTime + 0.03, scary);
}
export function scurry(pos) { // små tassar som springer iväg
  if (!inited) return;
  const o = place(pos, true), t = ctx.currentTime;
  for (let i = 0; i < 9; i++) noise(o, t + i * 0.075 + rnd(0, 0.02), { f: [rnd(500, 1100)], q: 2, dur: 0.05, vol: 0.55 * (1 - i / 10) });
}
export function step(outside) {
  if (!inited) return;
  const t = ctx.currentTime;
  if (outside) noise(master, t, { f: [rnd(1800, 2600), 1200], q: 0.7, dur: 0.13, vol: 0.045, a: 0.03 });
  else { const g = gain(1); g.connect(caveBus); g.connect(reverb); noise(g, t, { type: 'lowpass', f: [rnd(500, 800), 160], dur: 0.12, vol: 0.32 }); }
}
export function lampBuzz() { if (inited) for (const d of [0, 0.09, 0.3, 0.38]) noise(caveBus, ctx.currentTime + d, { f: [3200], q: 8, dur: 0.05, vol: 0.6 }); }
export function sparkle() {
  if (!inited) return;
  [84, 88, 91, 96].forEach((m, i) => tone(master, ctx.currentTime + i * 0.07, { f: [mtof(m)], dur: 0.5, vol: 0.09 }));
}
export function fanfare() {
  if (!inited) return;
  [72, 76, 79, 84, 79, 84, 88].forEach((m, i) => { tone(master, ctx.currentTime + i * 0.13, { type: 'triangle', f: [mtof(m)], dur: 0.7, vol: 0.2 }); });
}

// ---------- musik ----------
// Samma melodi på båda ställena: speldosa i moll i grottan, glad ukulele i dur på ängen.
const MELODY = [76,0,79,76,72,0,74,76, 74,0,71,74,79,0,0,0, 72,0,76,81,79,0,76,0, 77,81,79,77,76,0,74,0,
  76,0,79,76,84,0,83,79, 81,0,79,74,71,0,74,0, 72,74,76,79,77,0,76,74, 72,0,79,0,84,0,0,0];
const CHORDS = [[60,64,67],[59,62,67],[57,60,64],[57,60,65],[60,64,67],[59,62,67],[57,60,65],[60,64,67]];
const BASS = [48, 43, 45, 41, 48, 43, 41, 48];
const MINOR = { 4: -1, 9: -1, 11: -1 };
let stepI = 0, nextT = 0, caveI = 0, caveT = 0;

function pluck(out, t, m, vol, dur = 0.35) {
  const lp = filter('lowpass', 2600, 0.7); lp.connect(out);
  tone(lp, t, { type: 'triangle', f: [mtof(m)], dur, vol, a: 0.004 });
  tone(lp, t, { type: 'sawtooth', f: [mtof(m)], dur: dur * 0.5, vol: vol * 0.18, a: 0.003 });
}
function schedule() {
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (nextT < now) nextT = now + 0.05;
  if (caveT < now) caveT = now + 0.1;
  const E = 60 / 112 / 2;
  while (nextT < now + 0.18) {
    if (meadow > 0.02) {
      const i = stepI % 64, bar = i >> 3, b = i & 7, t = nextT + (b & 1 ? E * 0.18 : 0); // lite sväng
      const m = MELODY[i];
      if (m) { tone(happyBus, t, { f: [mtof(m + 12)], dur: 0.7, vol: 0.085 }); pluck(happyBus, t, m, 0.15, 0.45); }
      if (b === 0 || b === 4) tone(happyBus, t, { type: 'triangle', f: [mtof(BASS[bar] + (b ? 7 : 0))], dur: 0.42, vol: 0.27 });
      if (b === 2 || b === 6 || b === 7) CHORDS[bar].forEach((n, k) => pluck(happyBus, t + k * 0.012, n, 0.055, 0.22));
      noise(happyBus, t, { type: 'highpass', f: [7000], dur: 0.04, vol: b & 1 ? 0.018 : 0.03 });
      if (b === 2 || b === 6) noise(partyBus, t, { f: [1700], q: 0.8, dur: 0.12, vol: 0.2 });
      if (b === 0 || b === 4 || b === 5) tone(partyBus, t, { f: [130, 48], dur: 0.18, vol: 0.5 });
      if (b === 3 || b === 6) tone(partyBus, t, { f: [mtof(CHORDS[bar][2] + 24)], dur: 0.3, vol: 0.06 });
    }
    stepI++; nextT += E;
  }
  while (caveT < now + 0.2) {
    let m = MELODY[caveI++ % 32];
    if (m && meadow < 0.95 && Math.random() < 0.8) {
      m += MINOR[m % 12] || 0;
      const g = gain(1); g.connect(caveBus); g.connect(reverb);
      tone(g, caveT, { f: [mtof(m) * rnd(0.992, 1.008)], dur: 1.7, vol: 0.05 * (1 - meadow) });
      tone(g, caveT, { f: [mtof(m) * 3.01], dur: 0.4, vol: 0.011 * (1 - meadow) });
    }
    caveT += 0.62;
  }
}

/** m: 0 = grotta, 1 = äng. tension: hjärtslag 0–1. */
export function updateAudio(dt, m, tension, cam, fwd, party) {
  if (!inited) return;
  meadow = m;
  const t = ctx.currentTime, L = ctx.listener;
  caveBus.gain.setTargetAtTime((1 - m) ** 1.5, t, 0.15);
  wet.gain.setTargetAtTime(0.55 * (1 - m), t, 0.2);
  happyBus.gain.setTargetAtTime(m * 0.9, t, 0.2);
  partyBus.gain.setTargetAtTime(party ? 1 : 0, t, 0.5);
  if (L.positionX) {
    L.positionX.value = cam.x; L.positionY.value = cam.y; L.positionZ.value = cam.z;
    L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z;
  } else { L.setPosition(cam.x, cam.y, cam.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }

  if (m < 0.9) {
    heartTimer -= dt;
    if (heartTimer < 0 && tension > 0.05) {
      heartTimer = 1.15 - tension * 0.55;
      for (const [d, v] of [[0, 1], [0.17, 0.7]]) tone(caveBus, t + d, { f: [62, 36], dur: 0.2, vol: 0.65 * v * tension });
    }
    dripTimer -= dt;
    if (dripTimer < 0) {
      dripTimer = rnd(0.8, 4);
      const f = rnd(900, 1900), a = rnd(0, 6.28);
      tone(place({ x: cam.x + Math.cos(a) * 6, y: cam.y + 1, z: cam.z + Math.sin(a) * 6 }, true), t, { f: [f, f * 1.7], dur: 0.09, vol: 0.18 * (1 - m) });
    }
  }
  if (m > 0.3) {
    birdTimer -= dt;
    if (birdTimer < 0) {
      birdTimer = rnd(0.9, 3.5);
      const a = rnd(0, 6.28), o = place({ x: cam.x + Math.cos(a) * 12, y: cam.y + 6, z: cam.z + Math.sin(a) * 12 }, false), f = rnd(2300, 3600);
      for (let i = 0, n = 2 + Math.floor(rnd(0, 4)); i < n; i++) tone(o, t + i * 0.13, { f: [f, f * rnd(1.1, 1.4), f * 0.95], dur: 0.1, vol: 0.16 * m });
    }
  }
}
