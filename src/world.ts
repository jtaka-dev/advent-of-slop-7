// The garden's state and its ticking: time of day, the year, growth, and the wildlife
// that passes through. Plants age in garden hours; wildlife moves in real seconds.

import { window365, type RGB } from './color';
import { scaleAt } from './layout';
import { seasonAt } from './seasons';
import { speciesById } from './species';
import type { DragState, Layout, Light, Plant, SaveData } from './types';

const TAU = Math.PI * 2;
export const MAX_PLANTS = 64;

export interface Koi {
  u: number; // pond-local, ellipse units (-1..1)
  v: number;
  ang: number;
  spd: number;
  ph: number;
  s: number;
  c: RGB;
}

export interface Deer {
  x: number;
  y: number;
  dir: number;
  spd: number;
  ph: number;
  state: 'walk' | 'graze';
  timer: number;
  antlers: boolean;
  s: number;
}

export interface Bird {
  x: number;
  y: number;
  dir: number;
  spd: number;
  ph: number;
  s: number;
}

export interface Butterfly {
  x: number;
  y: number;
  tx: number;
  ty: number;
  ax: number;
  ay: number;
  ph: number;
  life: number;
  c: RGB;
}

export interface Firefly {
  x: number;
  y: number;
  ph: number;
}

export type ParticleType = 'petal' | 'leaf' | 'snow' | 'spark';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  type: ParticleType;
  s: number;
  c: RGB;
}

export interface World {
  hours: number;
  day: number;
  speed: number; // garden hours per real second
  paused: boolean;
  time: number; // real seconds since load
  plants: Plant[];
  nextId: number;
  koi: Koi[];
  deer: Deer | null;
  birds: Bird[];
  butterflies: Butterfly[];
  fireflies: Firefly[];
  particles: Particle[];
  nextBird: number;
  nextDeer: number;
  nextButterfly: number;
  drag: DragState | null;
  hoverId: number;
}

const KOI_COLORS: RGB[] = [
  [230, 112, 42],
  [240, 186, 130],
  [214, 74, 52],
  [244, 240, 230],
];

const BUTTERFLY_COLORS: RGB[] = [
  [240, 160, 60],
  [245, 245, 235],
  [250, 210, 90],
];

const LEAF_COLORS: RGB[] = [
  [222, 110, 48],
  [196, 74, 44],
  [226, 160, 60],
];

const STARTER: [string, number, number, number, number][] = [
  // species, nx, ny, age in garden hours, seed
  ['sakura', 0.16, 0.6, 55, 11],
  ['kaede', 0.85, 0.585, 66, 97],
  ['matsu', 0.31, 0.575, 90, 233],
  ['ume', 0.07, 0.71, 66, 401],
  ['take', 0.585, 0.635, 6, 77],
  ['tsutsuji', 0.36, 0.68, 18, 512],
  ['ashi', 0.57, 0.88, 4, 911],
  ['hasu', 0.75, 0.86, 9, 337],
];

function starterPlants(): Plant[] {
  return STARTER.map(([sp, nx, ny, age, seed], i) => ({
    id: i + 1,
    sp: sp as string,
    nx,
    ny,
    age,
    seed,
    matured: false,
  }));
}

export function createWorld(saved: SaveData | null): World {
  const w: World = {
    hours: saved?.hours ?? 9.4,
    day: saved?.day ?? 0,
    speed: 0.25,
    paused: false,
    time: 0,
    plants: [],
    nextId: 1,
    koi: [],
    deer: null,
    birds: [],
    butterflies: [],
    fireflies: [],
    particles: [],
    nextBird: 5,
    nextDeer: 16,
    nextButterfly: 3,
    drag: null,
    hoverId: -1,
  };
  if (saved !== null) {
    for (const p of saved.plants) {
      if (!speciesById.has(p.sp)) continue;
      w.plants.push({
        id: w.nextId++,
        sp: p.sp,
        nx: p.nx,
        ny: p.ny,
        age: p.age,
        seed: p.seed,
        matured: p.matured,
      });
    }
  } else {
    w.plants = starterPlants();
    w.nextId = w.plants.length + 1;
  }
  for (let i = 0; i < 3; i++) {
    w.koi.push({
      u: (Math.random() - 0.5) * 1.1,
      v: (Math.random() - 0.5) * 1.1,
      ang: Math.random() * TAU,
      spd: 0.06 + Math.random() * 0.05,
      ph: Math.random() * TAU,
      s: 9 + Math.random() * 7,
      c: KOI_COLORS[i % KOI_COLORS.length] as RGB,
    });
  }
  return w;
}

export function addPlant(w: World, sp: string, nx: number, ny: number): Plant | null {
  if (w.plants.length >= MAX_PLANTS) return null;
  const p: Plant = {
    id: w.nextId++,
    sp,
    nx,
    ny,
    age: 0,
    seed: (Math.random() * 0xffffffff) >>> 0,
    matured: false,
  };
  w.plants.push(p);
  return p;
}

// A signed gust, -1..1, shared by everything that sways.
export const windAt = (time: number): number =>
  (Math.sin(time * 0.5) + Math.sin(time * 0.23 + 2) + Math.sin(time * 1.7 + 4)) / 3;

function burst(w: World, p: Plant, layout: Layout): void {
  const s = scaleAt(layout, p.ny);
  const x = p.nx * layout.w;
  const y = p.ny * layout.h - 60 * s;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + Math.random() * 0.4;
    const v = 22 + Math.random() * 30;
    w.particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 12,
      rot: 0,
      vr: 0,
      life: 0.9 + Math.random() * 0.5,
      type: 'spark',
      s: 1.6 + Math.random() * 1.4,
      c: [255, 240, 190],
    });
  }
}

function updateKoi(w: World, dt: number): void {
  for (const k of w.koi) {
    k.ang += Math.sin(w.time * 0.6 + k.ph) * 0.9 * dt;
    k.u += Math.cos(k.ang) * k.spd * dt;
    k.v += Math.sin(k.ang) * k.spd * dt * 0.45;
    if (k.u * k.u + k.v * k.v > 0.62) {
      const toC = Math.atan2(-k.v, -k.u);
      let diff = toC - k.ang;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      k.ang += diff * Math.min(1, dt * 3);
    }
  }
}

function updateBirds(w: World, dt: number, light: Light, layout: Layout): void {
  if (light.night < 0.35 && w.time > w.nextBird) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const y = layout.horizon * (0.12 + Math.random() * 0.5);
    const n = 3 + Math.floor(Math.random() * 5);
    const x0 = dir > 0 ? -60 : layout.w + 60;
    const spd = 46 + Math.random() * 34;
    for (let i = 0; i < n; i++) {
      w.birds.push({
        x: x0 - dir * i * (14 + Math.random() * 22),
        y: y + (Math.random() - 0.5) * 40,
        dir,
        spd: spd * (0.9 + Math.random() * 0.2),
        ph: Math.random() * TAU,
        s: 0.7 + Math.random() * 0.7,
      });
    }
    w.nextBird = w.time + 24 + Math.random() * 46;
  }
  for (let i = w.birds.length - 1; i >= 0; i--) {
    const b = w.birds[i] as Bird;
    b.x += b.dir * b.spd * dt;
    b.y += Math.sin(w.time * 1.4 + b.ph) * 6 * dt;
    if ((b.dir > 0 && b.x > layout.w + 80) || (b.dir < 0 && b.x < -80)) {
      w.birds.splice(i, 1);
    }
  }
}

function updateDeer(w: World, dt: number, light: Light, layout: Layout): void {
  if (w.deer === null && light.night < 0.4 && w.time > w.nextDeer) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    w.deer = {
      x: dir > 0 ? -80 : layout.w + 80,
      y: layout.horizon + (layout.h - layout.horizon) * (0.08 + Math.random() * 0.34),
      dir,
      spd: 34 + Math.random() * 22,
      ph: 0,
      state: 'walk',
      timer: 0,
      antlers: Math.random() < 0.6,
      s: 0.8 + Math.random() * 0.5,
    };
  }
  const deer = w.deer;
  if (deer === null) return;
  if (deer.state === 'walk') {
    deer.x += deer.dir * deer.spd * dt;
    deer.ph += dt * deer.spd * 0.22;
    if (Math.random() < dt * 0.06) {
      deer.state = 'graze';
      deer.timer = 1.5 + Math.random() * 2.5;
    }
    if ((deer.dir > 0 && deer.x > layout.w + 90) || (deer.dir < 0 && deer.x < -90)) {
      w.deer = null;
      w.nextDeer = w.time + 50 + Math.random() * 110;
    }
  } else {
    deer.timer -= dt;
    deer.ph += dt * 2;
    if (deer.timer <= 0) deer.state = 'walk';
  }
}

function updateButterflies(w: World, dt: number, light: Light, layout: Layout): void {
  if (light.night < 0.3 && w.time > w.nextButterfly && w.butterflies.length < 3) {
    const spots = w.plants.filter((p) => !speciesById.get(p.sp)?.inPond);
    if (spots.length > 0) {
      const p = spots[Math.floor(Math.random() * spots.length)] as Plant;
      const ax = p.nx * layout.w;
      const ay = p.ny * layout.h - 34;
      w.butterflies.push({
        x: ax,
        y: ay,
        tx: ax,
        ty: ay,
        ax,
        ay,
        ph: Math.random() * TAU,
        life: 18 + Math.random() * 20,
        c: BUTTERFLY_COLORS[Math.floor(Math.random() * BUTTERFLY_COLORS.length)] as RGB,
      });
    }
    w.nextButterfly = w.time + 6 + Math.random() * 14;
  }
  for (let i = w.butterflies.length - 1; i >= 0; i--) {
    const b = w.butterflies[i] as Butterfly;
    if (Math.random() < dt * 0.5) {
      b.tx = b.ax + (Math.random() - 0.5) * 90;
      b.ty = b.ay + (Math.random() - 0.5) * 50;
    }
    b.x += (b.tx - b.x) * dt * 1.6 + Math.sin(w.time * 3 + b.ph) * 22 * dt;
    b.y += (b.ty - b.y) * dt * 1.6 + Math.cos(w.time * 2.6 + b.ph * 1.7) * 16 * dt;
    b.life -= dt;
    if (b.life <= 0) w.butterflies.splice(i, 1);
  }
}

function updateFireflies(w: World, dt: number, light: Light, layout: Layout): void {
  const want = light.night > 0.55 ? 13 : 0;
  if (w.fireflies.length < want) {
    const f: Firefly = { x: 0, y: 0, ph: Math.random() * TAU };
    if (Math.random() < 0.7) {
      const a = Math.random() * TAU;
      f.x = layout.pond.cx + Math.cos(a) * layout.pond.rx * (1 + Math.random() * 0.5);
      f.y = layout.pond.cy + Math.sin(a) * layout.pond.ry * (1.2 + Math.random() * 0.9);
    } else {
      f.x = Math.random() * layout.w;
      f.y = layout.horizon + Math.random() * (layout.h - layout.horizon);
    }
    w.fireflies.push(f);
  } else if (w.fireflies.length > want) {
    w.fireflies.pop();
  }
  for (const f of w.fireflies) {
    f.x += Math.sin(w.time * 0.7 + f.ph * 7) * 16 * dt;
    f.y += Math.cos(w.time * 0.9 + f.ph * 5) * 12 * dt;
  }
}

function spawnParticles(w: World, dt: number, layout: Layout): void {
  const m = seasonAt(w.day);
  const grown = (spId: string): Plant[] => {
    const sp = speciesById.get(spId);
    if (sp === undefined) return [];
    return w.plants.filter((p) => p.sp === spId && p.age >= sp.matureHours * 0.45);
  };

  const add = (n: number, make: () => Particle): void => {
    for (let i = 0; i < n; i++) w.particles.push(make());
  };
  const fractional = (rate: number): number => {
    const n = rate * dt;
    return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
  };

  const snow = window365(m.doy, 356, 55);
  if (snow > 0.02) {
    add(fractional(30 * snow), () => ({
      x: Math.random() * layout.w,
      y: -8,
      vx: 6 + Math.random() * 10,
      vy: 22 + Math.random() * 22,
      rot: Math.random() * TAU,
      vr: 0,
      life: 40,
      type: 'snow',
      s: 1 + Math.random() * 1.8,
      c: [245, 248, 252],
    }));
  }

  const sakura = grown('sakura');
  if (sakura.length > 0 && m.spring > 0.3) {
    const bl = window365(m.doy, 82, 45) * m.spring;
    const rate = Math.min(9, 1.1 * sakura.length) * bl;
    add(fractional(rate), () => {
      const p = sakura[Math.floor(Math.random() * sakura.length)] as Plant;
      const s = scaleAt(layout, p.ny);
      return {
        x: p.nx * layout.w + (Math.random() - 0.5) * 70 * s,
        y: p.ny * layout.h - (40 + Math.random() * 55) * s,
        vx: 8 + Math.random() * 16,
        vy: 8 + Math.random() * 12,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 3,
        life: 6 + Math.random() * 4,
        type: 'petal',
        s: 2 + Math.random() * 1.6,
        c: [248, 205, 216],
      };
    });
  }

  const kaede = grown('kaede');
  if (kaede.length > 0 && m.autumn > 0.3) {
    const rate = Math.min(8, 1.2 * kaede.length) * m.autumn;
    add(fractional(rate), () => {
      const p = kaede[Math.floor(Math.random() * kaede.length)] as Plant;
      const s = scaleAt(layout, p.ny);
      return {
        x: p.nx * layout.w + (Math.random() - 0.5) * 70 * s,
        y: p.ny * layout.h - (40 + Math.random() * 55) * s,
        vx: 5 + Math.random() * 10,
        vy: 14 + Math.random() * 10,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 4,
        life: 8 + Math.random() * 5,
        type: 'leaf',
        s: 3 + Math.random() * 2.5,
        c: LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)] as RGB,
      };
    });
  }

  if (w.particles.length > 260) w.particles.splice(0, w.particles.length - 260);
}

function updateParticles(w: World, dt: number, layout: Layout): void {
  for (let i = w.particles.length - 1; i >= 0; i--) {
    const p = w.particles[i] as Particle;
    p.life -= dt;
    if (p.type === 'spark') {
      p.vy += 26 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    } else if (p.type === 'snow') {
      p.x += (p.vx + Math.sin(w.time * 0.8 + p.rot) * 8) * dt;
      p.y += p.vy * dt;
    } else {
      p.x += (p.vx + Math.sin(w.time * 1.8 + p.rot) * 16) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    if (p.life <= 0 || p.y > layout.h + 12) w.particles.splice(i, 1);
  }
}

export function updateWorld(w: World, dt: number, light: Light, layout: Layout): void {
  w.time += dt;
  if (!w.paused) {
    const g = dt * w.speed;
    w.hours += g;
    while (w.hours >= 24) {
      w.hours -= 24;
      w.day += 1;
    }
    for (const p of w.plants) {
      p.age += g;
      const sp = speciesById.get(p.sp);
      if (sp !== undefined && !p.matured && p.age >= sp.matureHours) {
        p.matured = true;
        burst(w, p, layout);
      }
    }
  }
  updateKoi(w, dt);
  updateBirds(w, dt, light, layout);
  updateDeer(w, dt, light, layout);
  updateButterflies(w, dt, light, layout);
  updateFireflies(w, dt, light, layout);
  spawnParticles(w, dt, layout);
  updateParticles(w, dt, layout);
}