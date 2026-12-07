// Everything you hear is synthesised: wind through a low-passed noise loop, an occasional
// bell, and birdsong by day. No audio files, nothing to download.

import type { Light } from './types';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let started = false;
let night = 0;

const PENTA = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33];

function noiseBuffer(c: AudioContext): AudioBuffer {
  const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  return buf;
}

export function ensureAudio(): void {
  if (started) {
    void ctx?.resume();
    return;
  }
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    lp.Q.value = 0.6;
    const wg = ctx.createGain();
    wg.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.028;
    lfo.connect(lfoG);
    lfoG.connect(wg.gain);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.11;
    const lfo2G = ctx.createGain();
    lfo2G.gain.value = 160;
    lfo2.connect(lfo2G);
    lfo2G.connect(lp.frequency);
    src.connect(lp);
    lp.connect(wg);
    wg.connect(master);
    src.start();
    lfo.start();
    lfo2.start();

    started = true;
    scheduleBell();
    scheduleBird();
  } catch {
    ctx = null;
  }
}

export function setMuted(m: boolean): void {
  muted = m;
  if (master !== null && ctx !== null) {
    master.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.1);
  }
}

export function setNight(l: Light): void {
  night = l.night;
}

function scheduleBell(): void {
  window.setTimeout(() => {
    bell();
    scheduleBell();
  }, 9000 + Math.random() * 18000);
}

function bell(): void {
  if (ctx === null || master === null || muted) return;
  const t = ctx.currentTime;
  const f = PENTA[Math.floor(Math.random() * PENTA.length)] as number;
  for (const [mult, g0] of [
    [1, 0.045],
    [2.003, 0.018],
  ] as const) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f * mult * (1 + (Math.random() - 0.5) * 0.004);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(g0, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 2.5);
  }
}

function scheduleBird(): void {
  window.setTimeout(() => {
    birds();
    scheduleBird();
  }, 3500 + Math.random() * 9000);
}

function birds(): void {
  if (ctx === null || master === null || muted || night > 0.45) return;
  const t0 = ctx.currentTime + 0.05;
  const n = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const t = t0 + i * (0.13 + Math.random() * 0.1);
    const o = ctx.createOscillator();
    o.type = 'sine';
    const f = 2300 + Math.random() * 900;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * (1.25 + Math.random() * 0.35), t + 0.05);
    o.frequency.exponentialRampToValueAtTime(f * 0.82, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.02, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.14);
  }
}