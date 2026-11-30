// src/utils/sounds.js
// Kick, post and bounce sounds are synthesised with Web Audio; the crowd and the
// net use the recordings in /public/assets.
let ctx = null;
let master = null;
let noise = null;
let lastBounce = 0;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function envelope(node, t, peak, attack, decay) {
  node.gain.setValueAtTime(0.0001, t);
  node.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function thump(t, from, to, peak, decay) {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + decay * 0.7);
  const g = ctx.createGain();
  envelope(g, t, peak, 0.004, decay);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + decay + 0.05);
}

function hiss(t, freq, q, peak, decay) {
  const n = ctx.createBufferSource();
  n.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  envelope(g, t, peak, 0.002, decay);
  n.connect(f).connect(g).connect(master);
  n.start(t);
  n.stop(t + decay + 0.05);
}

export function playKick(power = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  thump(t, 150, 48, 0.9 * power, 0.16);
  hiss(t, 1400, 0.9, 0.45 * power, 0.05);
}

export function playBounce(speed) {
  if (!ctx) return;
  const now = performance.now();
  if (now - lastBounce < 90) return;
  lastBounce = now;
  const v = Math.min(1, speed / 14);
  if (v < 0.08) return;
  const t = ctx.currentTime;
  thump(t, 110, 55, 0.45 * v, 0.12);
  hiss(t, 700, 0.7, 0.12 * v, 0.04);
}

export function playPost(speed) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const v = Math.min(1, 0.25 + speed / 20);
  [523, 1063, 1618, 2690].forEach((f, i) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const g = ctx.createGain();
    envelope(g, t, (0.22 * v) / (i + 1), 0.002, 0.9 - i * 0.15);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 1);
  });
  hiss(t, 3000, 1.5, 0.3 * v, 0.03);
}

// --- recorded sounds ---------------------------------------------------------
let crowd = null;
let net = null;
let crowdTween = 0;
const CROWD_BASE = 0.12;

function tweenCrowd(to, seconds, then) {
  if (!crowd) return;
  cancelAnimationFrame(crowdTween);
  const from = crowd.volume;
  const start = performance.now();
  const tick = () => {
    const k = Math.min(1, (performance.now() - start) / (seconds * 1000));
    crowd.volume = from + (to - from) * k;
    if (k < 1) crowdTween = requestAnimationFrame(tick);
    else then?.();
  };
  crowdTween = requestAnimationFrame(tick);
}

export function startCrowd() {
  if (!crowd) {
    crowd = new Audio('/assets/crowd.mp3');
    crowd.loop = true;
    crowd.volume = 0;
  }
  crowd.play().catch(() => {});
  tweenCrowd(CROWD_BASE, 1.5);
}

export function stopCrowd() {
  if (!crowd) return;
  tweenCrowd(0, 0.8, () => crowd.pause());
}

export function cheer() {
  if (!crowd) return;
  tweenCrowd(0.6, 0.35, () => setTimeout(() => tweenCrowd(CROWD_BASE, 4), 1800));
}

export function playNet() {
  if (!net) {
    net = new Audio('/assets/net.mp3');
    net.volume = 0.55;
  }
  net.currentTime = 0;
  net.play().catch(() => {});
}
