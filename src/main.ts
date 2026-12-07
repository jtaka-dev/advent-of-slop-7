// The page starts here: canvas, world, loop, and every wire between them.

import { ensureAudio, setMuted, setNight } from './audio';
import { buildAssets, render, type Assets } from './render';
import { lightAt } from './sky';
import { speciesById } from './species';
import { SEASON_OFFSET } from './seasons';
import { loadGarden, saveGarden } from './storage';
import { buildLayout, nearestPondPoint, pondNorm, scaleAt } from './layout';
import { buildUi, type Ui } from './ui';
import { addPlant, createWorld, MAX_PLANTS, updateWorld } from './world';
import type { Layout, SaveData } from './types';

const canvas = document.querySelector<HTMLCanvasElement>('#garden');
if (canvas === null) throw new Error('missing #garden');
const ctx = canvas.getContext('2d');
if (ctx === null) throw new Error('no 2d context');

let layout: Layout = buildLayout(window.innerWidth, window.innerHeight);
let assets: Assets = buildAssets(ctx, layout.w, layout.h);

const saved = loadGarden();
const world = createWorld(saved);
let muted = saved?.muted ?? false;
setMuted(muted);

let dirty = false;
let saveClock = 0;
let selected: string | null = null;

const resize = (): void => {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  layout = buildLayout(window.innerWidth, window.innerHeight);
  canvas.width = Math.floor(layout.w * dpr);
  canvas.height = Math.floor(layout.h * dpr);
  canvas.style.width = `${layout.w}px`;
  canvas.style.height = `${layout.h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  assets = buildAssets(ctx, layout.w, layout.h);
};
window.addEventListener('resize', resize);
resize();

function snapshot(): SaveData {
  return {
    v: 1,
    hours: world.hours,
    day: world.day,
    muted,
    plants: world.plants.map((p) => ({
      sp: p.sp,
      nx: p.nx,
      ny: p.ny,
      age: p.age,
      seed: p.seed,
      matured: p.matured,
    })),
  };
}

// Where would this plant go, and is that allowed?
function placementFor(spId: string, x: number, y: number): { nx: number; ny: number; valid: boolean; msg?: string } {
  const sp = speciesById.get(spId);
  const nx = x / layout.w;
  const ny = y / layout.h;
  if (sp === undefined) return { nx, ny, valid: false };
  if (sp.inPond) {
    const pn = pondNorm(layout, x, y);
    if (pn <= 1) return { nx, ny, valid: true };
    if (pn <= 2.4) {
      const p = nearestPondPoint(layout, x, y);
      return { nx: p.x / layout.w, ny: p.y / layout.h, valid: true };
    }
    return { nx, ny, valid: false, msg: 'The lotus needs the pond' };
  }
  const inBand =
    y > layout.horizon + layout.h * 0.045 && y < layout.h * 0.97 && x > layout.w * 0.015 && x < layout.w * 0.985;
  if (!inBand) return { nx, ny, valid: false };
  if (pondNorm(layout, x, y) < 1.15) return { nx, ny, valid: false, msg: 'Only the lotus goes in the water' };
  for (const p of world.plants) {
    const dx = (p.nx - nx) * layout.w;
    const dy = (p.ny - ny) * layout.h;
    if (dx * dx + dy * dy < 18 * 18) return { nx, ny, valid: false, msg: 'Too close to another plant' };
  }
  return { nx, ny, valid: true };
}

function tryPlace(spId: string, x: number, y: number): void {
  if (world.plants.length >= MAX_PLANTS) {
    ui.toast('The garden is full');
    return;
  }
  const pl = placementFor(spId, x, y);
  if (!pl.valid) {
    if (pl.msg !== undefined) ui.toast(pl.msg);
    return;
  }
  addPlant(world, spId, pl.nx, pl.ny);
  dirty = true;
}

function plantAt(x: number, y: number): number {
  let best = -1;
  let bestD = 42 * 42;
  for (const p of world.plants) {
    const px = p.nx * layout.w;
    const py = p.ny * layout.h;
    const s = scaleAt(layout, p.ny);
    const d = Math.min((px - x) ** 2 + (py - y) ** 2, (px - x) ** 2 + (py - 44 * s - y) ** 2);
    if (d < bestD) {
      bestD = d;
      best = p.id;
    }
  }
  return best;
}

function removePlant(id: number): void {
  world.plants = world.plants.filter((p) => p.id !== id);
  world.hoverId = -1;
  dirty = true;
}

const ui: Ui = buildUi(
  {
    onSelect: (sp) => {
      selected = selected === sp ? null : sp;
      ui.setSelected(selected);
      if (selected === null) world.drag = null;
    },
    onDropStart: (sp) => {
      world.drag = { sp, x: -200, y: -200, valid: false };
    },
    onDropMove: (x, y) => {
      if (world.drag !== null) {
        world.drag.x = x;
        world.drag.y = y;
        world.drag.valid = placementFor(world.drag.sp, x, y).valid;
      }
    },
    onDropEnd: (x, y) => {
      const spId = world.drag?.sp;
      world.drag = null;
      if (spId !== undefined) tryPlace(spId, x, y);
    },
    onDropCancel: () => {
      world.drag = null;
    },
    onSpeed: (v) => {
      world.speed = v;
    },
    onTogglePause: () => {
      world.paused = !world.paused;
      return world.paused;
    },
    onMuteToggle: () => {
      muted = !muted;
      setMuted(muted);
      dirty = true;
      return muted;
    },
    onClear: () => {
      if (window.confirm('Clear the whole garden?')) {
        world.plants.length = 0;
        world.hoverId = -1;
        dirty = true;
        ui.toast('The garden is cleared');
      }
    },
    onSeason: (doy) => {
      world.day = doy - SEASON_OFFSET;
      dirty = true;
    },
  },
  muted,
);

// Canvas: place, hover, remove.
let downX = 0;
let downY = 0;
let downTime = 0;
let pressTimer = 0;
let suppress = false;

canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  downX = e.clientX;
  downY = e.clientY;
  downTime = performance.now();
  suppress = false;
  if (e.pointerType !== 'mouse') {
    window.clearTimeout(pressTimer);
    pressTimer = window.setTimeout(() => {
      const id = plantAt(downX, downY);
      if (id >= 0) {
        suppress = true;
        removePlant(id);
      }
    }, 550);
  }
});
canvas.addEventListener('pointermove', (e) => {
  const x = e.clientX;
  const y = e.clientY;
  if (Math.hypot(x - downX, y - downY) > 12) window.clearTimeout(pressTimer);
  if (selected !== null) {
    const pl = placementFor(selected, x, y);
    if (world.drag === null) world.drag = { sp: selected, x, y, valid: pl.valid };
    else {
      world.drag.x = x;
      world.drag.y = y;
      world.drag.valid = pl.valid;
    }
  } else {
    world.hoverId = plantAt(x, y);
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0) return;
  window.clearTimeout(pressTimer);
  if (suppress) {
    suppress = false;
    return;
  }
  if (performance.now() - downTime < 400 && selected !== null) {
    tryPlace(selected, e.clientX, e.clientY);
  }
});
canvas.addEventListener('pointerleave', () => {
  if (world.drag !== null && selected !== null) world.drag = null;
  world.hoverId = -1;
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const id = plantAt(e.clientX, e.clientY);
  if (id >= 0) removePlant(id);
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && selected !== null) {
    selected = null;
    world.drag = null;
    ui.setSelected(null);
  }
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault();
    world.paused = !world.paused;
    ui.setPaused(world.paused);
  }
});
window.addEventListener('pointerdown', ensureAudio);
window.addEventListener('pagehide', () => saveGarden(snapshot()));

let last = performance.now();
const frame = (now: number): void => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const light = lightAt(world.hours);
  if (world.drag !== null && selected !== null) {
    world.drag.valid = placementFor(world.drag.sp, world.drag.x, world.drag.y).valid;
  }
  updateWorld(world, dt, light, layout);
  render(ctx, { world, layout, light, assets });
  ui.updateClock(world);
  setNight(light);
  saveClock += dt;
  if (dirty || saveClock > 5) {
    saveGarden(snapshot());
    dirty = false;
    saveClock = 0;
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);