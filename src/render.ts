// Draws the whole scene, once per frame, in painterly order:
// sky, stars, sun and moon, clouds, Mt. Fuji, pagoda and ridges, birds, ground, torii, pond, plants and deer,
// butterflies, weather, fireflies, then the night wash and the drag ghost on top.

import { clamp01, css, mix, type RGB } from './color';
import { HORIZON, scaleAt } from './layout';
import { arcPos, makeLit, moonP, skyStops, sunP, type SkyStops } from './sky';
import { seasonAt, type SeasonMix } from './seasons';
import { speciesById } from './species';
import { windAt, type Bird, type Butterfly, type Deer, type World } from './world';
import type { Layout, Light, Plant } from './types';
import { mulberry32 } from './rng';

const TAU = Math.PI * 2;

export interface Assets {
  w: number;
  h: number;
  horizon: number;
  stars: { x: number; y: number; r: number; ph: number }[];
  ridgeFar: number[];
  ridgeNear: number[];
  clouds: { x: number; y: number; s: number; spd: number }[];
  stones: { a: number; r: number; s: number }[];
  vignette: CanvasGradient;
  groundTex: Map<number, HTMLCanvasElement>;
}

export interface RenderInput {
  world: World;
  layout: Layout;
  light: Light;
  assets: Assets;
}

function ridgeLine(w: number, amp: number, seedPhase: number[]): number[] {
  const n = Math.ceil(w / 8) + 2;
  const ys: number[] = [];
  const l1 = w * 0.9;
  const l2 = w * 0.37;
  const l3 = w * 0.13;
  for (let i = 0; i < n; i++) {
    const x = i * 8;
    const y =
      amp *
      (0.9 +
        0.55 * Math.sin(x / l1 + seedPhase[0]!) +
        0.3 * Math.sin(x / l2 + seedPhase[1]!) +
        0.15 * Math.sin(x / l3 + seedPhase[2]!));
    ys.push(y);
  }
  return ys;
}

export function buildAssets(ctx: CanvasRenderingContext2D, w: number, h: number): Assets {
  const rng = mulberry32(0xa055);
  const horizon = h * HORIZON;
  const stars: Assets['stars'] = [];
  for (let i = 0; i < 130; i++) {
    stars.push({
      x: rng() * w,
      y: rng() * horizon * 0.92,
      r: 0.8 + rng() * 1.4,
      ph: rng() * TAU,
    });
  }
  const clouds: Assets['clouds'] = [];
  for (let i = 0; i < 4; i++) {
    clouds.push({
      x: rng() * (w + 360),
      y: horizon * (0.12 + rng() * 0.4),
      s: 0.7 + rng() * 0.9,
      spd: 3 + rng() * 5,
    });
  }
  const stones: Assets['stones'] = [];
  for (let i = 0; i < 9; i++) {
    stones.push({
      a: (i / 9) * TAU + (rng() - 0.5) * 0.5,
      r: 1.04 + rng() * 0.1,
      s: 4 + rng() * 7,
    });
  }
  const vg = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.42, w / 2, h * 0.45, Math.hypot(w, h) * 0.62);
  vg.addColorStop(0, 'rgba(8,10,22,0)');
  vg.addColorStop(1, 'rgba(8,10,22,0.3)');
  return {
    w,
    h,
    horizon,
    stars,
    ridgeFar: ridgeLine(w, h * 0.075, [rng() * TAU, rng() * TAU, rng() * TAU]),
    ridgeNear: ridgeLine(w, h * 0.05, [rng() * TAU, rng() * TAU, rng() * TAU]),
    clouds,
    stones,
    vignette: vg,
    groundTex: new Map(),
  };
}

const GRASS: RGB[] = [
  [146, 180, 116], // spring
  [118, 164, 92], // summer
  [164, 158, 96], // autumn
  [226, 229, 229], // winter
];

function grassColor(m: SeasonMix): RGB {
  return [
    GRASS[0]![0] * m.spring + GRASS[1]![0] * m.summer + GRASS[2]![0] * m.autumn + GRASS[3]![0] * m.winter,
    GRASS[0]![1] * m.spring + GRASS[1]![1] * m.summer + GRASS[2]![1] * m.autumn + GRASS[3]![1] * m.winter,
    GRASS[0]![2] * m.spring + GRASS[1]![2] * m.summer + GRASS[2]![2] * m.autumn + GRASS[3]![2] * m.winter,
  ];
}

function groundTexture(assets: Assets, m: SeasonMix, layout: Layout): HTMLCanvasElement {
  const key = Math.floor(m.doy / 30);
  const cached = assets.groundTex.get(key);
  if (cached !== undefined) return cached;
  if (assets.groundTex.size > 2) assets.groundTex.clear();
  const cv = document.createElement('canvas');
  cv.width = Math.max(2, Math.floor(layout.w));
  cv.height = Math.max(2, Math.floor(layout.h - layout.horizon));
  const c = cv.getContext('2d');
  if (c !== null) {
    const g = grassColor(m);
    const rng = mulberry32((0x9a7a55 + key * 7919) >>> 0);
    const n = Math.floor((cv.width * cv.height) / 1800);
    c.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const x = rng() * cv.width;
      const y = rng() * cv.height;
      const col = mix(g, rng() < 0.5 ? [64, 92, 56] : [214, 222, 168], 0.25 + rng() * 0.3);
      c.strokeStyle = css(mix(col, [238, 240, 242], m.winter * 0.75), 0.5);
      const a = -Math.PI / 2 + (rng() - 0.5) * 0.7;
      const l = (3 + rng() * 5.5) * (0.6 + (y / cv.height) * 0.8);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
    }
    if (m.winter > 0.35) {
      const patches = Math.floor(10 * m.winter);
      for (let i = 0; i < patches; i++) {
        c.fillStyle = `rgba(240,243,246,${0.25 + rng() * 0.2})`;
        c.beginPath();
        c.ellipse(rng() * cv.width, rng() * cv.height, 20 + rng() * 55, 6 + rng() * 14, 0, 0, TAU);
        c.fill();
      }
    }
  }
  assets.groundTex.set(key, cv);
  return cv;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- sky pieces

function drawSky(ctx: CanvasRenderingContext2D, layout: Layout, sky: SkyStops): void {
  const g = ctx.createLinearGradient(0, 0, 0, layout.horizon * 1.18);
  g.addColorStop(0, css(sky.top));
  g.addColorStop(0.62, css(sky.mid));
  g.addColorStop(1, css(sky.bot));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, layout.w, layout.horizon * 1.18 + 1);
}

function drawStars(ctx: CanvasRenderingContext2D, assets: Assets, light: Light, time: number): void {
  if (light.night < 0.05) return;
  for (const s of assets.stars) {
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + s.ph));
    ctx.fillStyle = `rgba(235,240,255,${(light.night * tw * 0.9).toFixed(3)})`;
    ctx.fillRect(s.x, s.y, s.r, s.r);
  }
}

function drawSunMoon(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  light: Light,
  hours: number,
): void {
  const sp = sunP(hours);
  if (sp > -0.05 && sp < 1.05) {
    const pos = arcPos(clamp01(sp), layout.w, layout.horizon);
    const col = mix([255, 246, 218], [255, 176, 108], light.warm);
    const glow = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, 70);
    glow.addColorStop(0, css(col, 0.5 * (1 - light.night * 0.4)));
    glow.addColorStop(1, css(col, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(pos.x - 70, pos.y - 70, 140, 140);
    ctx.fillStyle = css(mix(col, [255, 255, 255], 0.3), 0.95);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 15, 0, TAU);
    ctx.fill();
  }
  const mp = moonP(hours);
  if (mp > 0 && mp < 1 && light.night > 0.1) {
    const pos = arcPos(mp, layout.w, layout.horizon);
    const glow = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, 55);
    glow.addColorStop(0, `rgba(226,232,255,${0.35 * light.night})`);
    glow.addColorStop(1, 'rgba(226,232,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(pos.x - 55, pos.y - 55, 110, 110);
    ctx.fillStyle = css([236, 238, 228], 0.95);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 12, 0, TAU);
    ctx.fill();
    ctx.fillStyle = css([214, 218, 210], 0.5);
    ctx.beginPath();
    ctx.arc(pos.x - 4, pos.y + 3, 2.6, 0, TAU);
    ctx.arc(pos.x + 4, pos.y - 3, 1.8, 0, TAU);
    ctx.fill();
  }
}

function drawClouds(
  ctx: CanvasRenderingContext2D,
  assets: Assets,
  layout: Layout,
  sky: SkyStops,
  light: Light,
  time: number,
): void {
  const col = mix([250, 250, 248], sky.mid, 0.3);
  const a = 0.5 * (1 - light.night * 0.7);
  if (a < 0.03) return;
  for (const c of assets.clouds) {
    const x = ((c.x + time * c.spd) % (layout.w + 360)) - 180;
    ctx.fillStyle = css(col, a);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(
        x + i * 26 * c.s - 40 * c.s,
        c.y + Math.sin(i * 2.1) * 6 * c.s,
        (34 - i * 4) * c.s,
        (10 - i) * c.s,
        0,
        0,
        TAU,
      );
      ctx.fill();
    }
  }
}

// Mt. Fuji on the far horizon: a broad, gentle cone with a notched summit and a snow cap,
// drawn before the ridges so they overlap its feet.
function drawFuji(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  sky: SkyStops,
  light: Light,
  m: SeasonMix,
): void {
  const lit = makeLit(light);
  const cx = layout.w * 0.4;
  const H = layout.h * 0.3;
  const halfW = Math.min(layout.w * 0.26, H * 2.1);
  const peakY = layout.horizon - H;
  const rim = halfW * 0.1; // half-width of the crater rim
  const dip = H * 0.03; // depth of the notch between the rims

  const cone = (): void => {
    ctx.beginPath();
    ctx.moveTo(cx - halfW, layout.horizon);
    ctx.bezierCurveTo(
      cx - halfW * 0.55,
      layout.horizon - H * 0.14,
      cx - rim * 2.6,
      peakY + H * 0.14,
      cx - rim,
      peakY,
    );
    ctx.quadraticCurveTo(cx, peakY + dip * 2, cx + rim, peakY);
    ctx.bezierCurveTo(
      cx + rim * 2.6,
      peakY + H * 0.14,
      cx + halfW * 0.55,
      layout.horizon - H * 0.14,
      cx + halfW,
      layout.horizon,
    );
    ctx.closePath();
  };

  const body = ctx.createLinearGradient(0, peakY, 0, layout.horizon);
  body.addColorStop(0, css(lit(mix(sky.mid, [108, 126, 164], 0.5)), 0.95));
  body.addColorStop(1, css(lit(mix(sky.mid, [172, 182, 204], 0.6)), 0.9));
  ctx.fillStyle = body;
  cone();
  ctx.fill();

  // Snow cap: white down to a ragged snow line, which sits lower in winter.
  ctx.save();
  cone();
  ctx.clip();
  const snowY = peakY + H * (0.42 - 0.14 * m.winter);
  const jag = H * 0.05;
  const rng = mulberry32(0x5eed);
  const steps = 9;
  ctx.beginPath();
  ctx.moveTo(cx - halfW - 4, snowY + jag);
  for (let i = 1; i <= steps; i++) {
    const x = cx - halfW - 4 + ((halfW * 2 + 8) * i) / steps;
    const low = i % 2 === 0;
    ctx.lineTo(x, snowY + (low ? jag : -jag) * (0.55 + rng() * 0.75));
  }
  ctx.lineTo(cx + halfW + 4, peakY - 8);
  ctx.lineTo(cx - halfW - 4, peakY - 8);
  ctx.closePath();
  ctx.fillStyle = css(lit(mix([248, 250, 252], sky.mid, 0.16)), 0.92);
  ctx.fill();
  ctx.restore();
}

// A three-tier pagoda on the far shore, its feet on the horizon line, hazed by distance.
function drawPagoda(ctx: CanvasRenderingContext2D, layout: Layout, sky: SkyStops, light: Light): void {
  const lit = makeLit(light);
  const u = (layout.h * 0.17) / 120;
  const haze = (c: RGB): RGB => lit(mix(c, sky.mid, 0.32));
  const roof = (w: number, y: number, h: number): void => {
    const hw = w / 2;
    ctx.beginPath();
    ctx.moveTo(-hw, y - 5);
    ctx.quadraticCurveTo(0, y + 5, hw, y - 5); // eave line, tips kicked up
    ctx.quadraticCurveTo(hw * 0.42, y - h * 0.62, 0, y - h);
    ctx.quadraticCurveTo(-hw * 0.42, y - h * 0.62, -hw, y - 5);
    ctx.closePath();
    ctx.fill();
  };
  ctx.save();
  ctx.translate(layout.w * 0.14, layout.horizon + 1);
  ctx.scale(u, u);
  ctx.fillStyle = css(haze([126, 118, 108]));
  ctx.fillRect(-32, -9, 64, 9); // stone platform
  const wall = css(haze([172, 94, 70]));
  const tile = css(haze([72, 76, 94]));
  ctx.fillStyle = wall;
  ctx.fillRect(-21, -36, 42, 27);
  ctx.fillRect(-17, -62, 34, 26);
  ctx.fillRect(-13, -86, 26, 24);
  ctx.fillStyle = tile; // roofs last, so each sits in front of the wall above it
  roof(78, -36, 13);
  roof(66, -62, 12);
  roof(54, -86, 11);
  ctx.fillStyle = css(haze([96, 88, 70])); // sorin spire with its rings
  ctx.fillRect(-1.5, -116, 3, 30);
  for (let i = 0; i < 3; i++) ctx.fillRect(-6 + i, -108 + i * 7, 12 - i * 2, 2);
  ctx.restore();
}

// A vermilion torii at the pond's left bank. It is drawn before the water, so the shore
// and surface hide its feet and the gate stands behind the pond.
function drawTorii(ctx: CanvasRenderingContext2D, layout: Layout, lit: (c: RGB) => RGB): void {
  const { cx, cy, rx, ry } = layout.pond;
  const ny = (cy - ry * 0.55) / layout.h;
  const s = scaleAt(layout, ny) * 1.75;
  ctx.save();
  ctx.translate(cx - rx * 0.72, cy - ry * 0.55);
  ctx.scale(s, s);
  ctx.fillStyle = 'rgba(20,26,18,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 30, 6, 0, 0, TAU);
  ctx.fill();
  const red = css(lit([186, 62, 46]));
  ctx.fillStyle = red;
  ctx.fillRect(-25, -76, 6, 76); // pillars
  ctx.fillRect(19, -76, 6, 76);
  ctx.fillRect(-31, -58, 62, 5); // nuki, the lower tie beam
  ctx.fillRect(-2.5, -74, 5, 16); // gakuzuka, the centre strut
  ctx.beginPath(); // kasagi, the top beam, sagging between kicked-up tips
  ctx.moveTo(-36, -78);
  ctx.quadraticCurveTo(0, -70, 36, -78);
  ctx.lineTo(36, -73);
  ctx.quadraticCurveTo(0, -65, -36, -73);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = css(lit([46, 42, 46])); // its black cap
  ctx.beginPath();
  ctx.moveTo(-38, -81);
  ctx.quadraticCurveTo(0, -73, 38, -81);
  ctx.lineTo(36, -78);
  ctx.quadraticCurveTo(0, -70, -36, -78);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRidge(
  ctx: CanvasRenderingContext2D,
  ys: number[],
  layout: Layout,
  top: string,
  base: string,
): void {
  let max = 1;
  for (const y of ys) {
    if (y > max) max = y;
  }
  const g = ctx.createLinearGradient(0, layout.horizon - max, 0, layout.horizon);
  g.addColorStop(0, top);
  g.addColorStop(1, base);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, layout.horizon);
  for (let i = 0; i < ys.length; i++) {
    ctx.lineTo(i * 8, layout.horizon - ys[i]!);
  }
  ctx.lineTo(layout.w, layout.horizon);
  ctx.closePath();
  ctx.fill();
}

function drawBird(ctx: CanvasRenderingContext2D, b: Bird, lit: (c: RGB) => RGB, time: number): void {
  const flap = Math.sin(time * 9 + b.ph);
  const s = b.s * 7;
  ctx.strokeStyle = css(lit([44, 44, 58]), 0.85);
  ctx.lineWidth = 1.6 * b.s;
  ctx.beginPath();
  ctx.moveTo(b.x - s, b.y);
  ctx.quadraticCurveTo(b.x - s * 0.4, b.y - s * 0.7 * flap, b.x, b.y);
  ctx.quadraticCurveTo(b.x + s * 0.4, b.y - s * 0.7 * flap, b.x + s, b.y);
  ctx.stroke();
}

// ---------------------------------------------------------------- ground and pond

function drawGround(
  ctx: CanvasRenderingContext2D,
  assets: Assets,
  layout: Layout,
  light: Light,
  m: SeasonMix,
  sky: SkyStops,
): void {
  const g = grassColor(m);
  const lit = makeLit(light);
  const grad = ctx.createLinearGradient(0, layout.horizon, 0, layout.h);
  grad.addColorStop(0, css(lit(mix(g, sky.bot, 0.3))));
  grad.addColorStop(1, css(lit(mix(g, [40, 60, 36], 0.15))));
  ctx.fillStyle = grad;
  ctx.fillRect(0, layout.horizon, layout.w, layout.h - layout.horizon);
  ctx.globalAlpha = 0.7;
  ctx.drawImage(groundTexture(assets, m, layout), 0, layout.horizon);
  ctx.globalAlpha = 1;
}

function pondPath(ctx: CanvasRenderingContext2D, layout: Layout): void {
  const { cx, cy, rx, ry } = layout.pond;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
}

function drawPond(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  light: Light,
  m: SeasonMix,
  sky: SkyStops,
): void {
  const lit = makeLit(light);
  const { cx, cy, rx, ry } = layout.pond;
  ctx.fillStyle = css(lit(mix([196, 184, 152], [120, 110, 90], m.winter * 0.3)), 0.9);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 1.07, ry * 1.14, 0, 0, TAU);
  ctx.fill();
  const surf = mix(sky.bot, [86, 138, 178], 0.55);
  const grad = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
  grad.addColorStop(0, css(lit(surf)));
  grad.addColorStop(1, css(lit(mix([52, 74, 84], [30, 40, 52], 0.4))));
  ctx.fillStyle = grad;
  pondPath(ctx, layout);
  ctx.fill();
}

function drawRipples(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  lit: (c: RGB) => RGB,
  sky: SkyStops,
  light: Light,
  time: number,
): void {
  const { cx, cy, rx, ry } = layout.pond;
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const ph = (time * 0.22 + i / 3) % 1;
    const a = (1 - ph) * 0.22 * (1 - light.night * 0.5);
    if (a < 0.02) continue;
    ctx.strokeStyle = css(lit(mix(sky.bot, [255, 255, 255], 0.4)), a);
    ctx.beginPath();
    ctx.ellipse(
      cx + (i - 1) * rx * 0.3,
      cy + (i - 1) * ry * 0.18,
      rx * (0.2 + 0.72 * ph),
      ry * (0.2 + 0.72 * ph),
      0,
      0,
      TAU,
    );
    ctx.stroke();
  }
}

function drawStones(ctx: CanvasRenderingContext2D, assets: Assets, layout: Layout, lit: (c: RGB) => RGB): void {
  const { cx, cy, rx, ry } = layout.pond;
  for (const st of assets.stones) {
    const x = cx + Math.cos(st.a) * rx * st.r;
    const y = cy + Math.sin(st.a) * ry * st.r * 1.08;
    ctx.fillStyle = css(lit(mix([128, 124, 118], [90, 88, 84], st.s / 11)));
    ctx.beginPath();
    ctx.ellipse(x, y, st.s, st.s * 0.62, st.a, 0, TAU);
    ctx.fill();
    ctx.fillStyle = css(lit([168, 164, 156]), 0.4);
    ctx.beginPath();
    ctx.ellipse(x - st.s * 0.2, y - st.s * 0.2, st.s * 0.5, st.s * 0.28, st.a, 0, TAU);
    ctx.fill();
  }
}

function drawKoi(
  ctx: CanvasRenderingContext2D,
  w: World,
  layout: Layout,
  lit: (c: RGB) => RGB,
): void {
  for (const k of w.koi) {
    const x = layout.pond.cx + k.u * layout.pond.rx * 0.85;
    const y = layout.pond.cy + k.v * layout.pond.ry * 0.85;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(k.ang);
    const s = k.s;
    const wig = Math.sin(w.time * 6 + k.ph) * 0.35;
    ctx.fillStyle = css(lit(k.c), 0.55);
    ctx.beginPath();
    ctx.moveTo(-s * 0.9, 0);
    ctx.quadraticCurveTo(-s * 1.5, wig * s * 0.8 - s * 0.3, -s * 1.7, wig * s);
    ctx.quadraticCurveTo(-s * 1.4, wig * s * 0.5, -s * 0.9, s * 0.18);
    ctx.fill();
    ctx.fillStyle = css(lit(k.c), 0.85);
    ctx.beginPath();
    ctx.ellipse(0, 0, s, s * 0.38, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = css(lit([245, 242, 235]), 0.75);
    ctx.beginPath();
    ctx.ellipse(s * 0.25, 0, s * 0.4, s * 0.22, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

// ---------------------------------------------------------------- creatures

function drawDeer(ctx: CanvasRenderingContext2D, d: Deer, lit: (c: RGB) => RGB): void {
  const cBody = lit([88, 66, 46]);
  const cDark = lit([58, 42, 30]);
  const graze = d.state === 'graze';
  const bob = d.state === 'walk' ? Math.sin(d.ph * 2) * 0.9 : 0;
  ctx.save();
  ctx.translate(d.x, d.y + bob);
  ctx.scale(d.dir >= 0 ? d.s : -d.s, d.s);

  ctx.fillStyle = 'rgba(20,24,16,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 26, 5, 0, 0, TAU);
  ctx.fill();

  const leg = (hx: number, off: number): void => {
    const swing = d.state === 'walk' ? Math.sin(d.ph + off) : 0;
    ctx.strokeStyle = css(cDark);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, -21);
    ctx.lineTo(hx + swing * 4, -11);
    ctx.lineTo(hx + swing * 8, 0);
    ctx.stroke();
  };

  leg(-13, Math.PI);
  leg(11, Math.PI);
  ctx.fillStyle = css(cBody);
  ctx.beginPath();
  ctx.ellipse(0, -27, 20, 10.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = css(lit([140, 112, 82]), 0.35);
  ctx.beginPath();
  ctx.ellipse(0, -23, 15, 5.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = css(cDark);
  ctx.beginPath();
  ctx.ellipse(-20, -31, 3, 4.5, 0.4, 0, TAU);
  ctx.fill();

  const headX = graze ? 24 : 27;
  const headY = graze ? -16 : -47;
  ctx.strokeStyle = css(cBody);
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(13, -32);
  ctx.quadraticCurveTo(19, graze ? -26 : -40, headX - 2, headY + 3);
  ctx.stroke();

  ctx.fillStyle = css(cDark);
  ctx.save();
  ctx.translate(headX, headY);
  ctx.rotate(graze ? 0.9 : -0.15);
  ctx.beginPath();
  ctx.ellipse(0, 0, 6.2, 3.9, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(5.4, 0.8, 2.6, 1.8, 0.2, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-2.5, -4.2, 1.7, 3.4, -0.5, 0, TAU);
  ctx.fill();
  if (d.antlers) {
    ctx.strokeStyle = css(lit([122, 102, 78]));
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-1, -3);
    ctx.quadraticCurveTo(-4, -10, -8, -13);
    ctx.moveTo(-3.4, -8.4);
    ctx.lineTo(-7.4, -8.8);
    ctx.moveTo(1.5, -3.2);
    ctx.quadraticCurveTo(0.5, -11, 2.5, -14.5);
    ctx.moveTo(0.9, -9.4);
    ctx.lineTo(4.6, -10.6);
    ctx.stroke();
  }
  ctx.restore();

  leg(-11, 0);
  leg(13, 0.6);
  ctx.restore();
}

function drawButterfly(ctx: CanvasRenderingContext2D, b: Butterfly, lit: (c: RGB) => RGB, time: number): void {
  const flap = Math.abs(Math.sin(time * 13 + b.ph)) * 0.85 + 0.15;
  const alpha = Math.min(1, b.life / 3);
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.fillStyle = css(lit(b.c), alpha * 0.9);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side * flap, 1);
    ctx.beginPath();
    ctx.ellipse(3.2, -1, 3.4, 2.4, 0.5, 0, TAU);
    ctx.ellipse(2.6, 1.8, 2.4, 1.8, -0.4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = css(lit([40, 34, 30]), alpha);
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.8, 2.6, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawFireflies(ctx: CanvasRenderingContext2D, w: World, time: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const f of w.fireflies) {
    const on = Math.max(0, Math.sin(time * 2.1 + f.ph * 13));
    const a = on * on * 0.8;
    if (a < 0.03) continue;
    const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 8);
    g.addColorStop(0, `rgba(214,255,150,${a.toFixed(3)})`);
    g.addColorStop(1, 'rgba(214,255,150,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(240,255,200,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 1.4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, w: World, lit: (c: RGB) => RGB): void {
  for (const p of w.particles) {
    if (p.type === 'spark') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = css(p.c, Math.min(1, p.life));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s, 0, TAU);
      ctx.fill();
      ctx.restore();
    } else if (p.type === 'snow') {
      ctx.fillStyle = css(lit(p.c), 0.85);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s, 0, TAU);
      ctx.fill();
    } else {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = css(lit(p.c), 0.9);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- plants

function drawPlant(
  ctx: CanvasRenderingContext2D,
  p: Plant,
  w: World,
  layout: Layout,
  lit: (c: RGB) => RGB,
  m: SeasonMix,
  shadow: boolean,
): void {
  const sp = speciesById.get(p.sp);
  if (sp === undefined) return;
  const x = p.nx * layout.w;
  const y = p.ny * layout.h;
  const s = scaleAt(layout, p.ny);
  const t = Math.min(1, p.age / sp.matureHours);
  if (shadow) {
    ctx.fillStyle = 'rgba(20,26,18,0.16)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2 * s, 24 * s * (0.4 + 0.6 * t), 6 * s * (0.4 + 0.6 * t), 0, 0, TAU);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  sp.draw(ctx, { seed: p.seed, t, time: w.time, wind: windAt(w.time), lit, season: m });
  ctx.restore();
}

// ---------------------------------------------------------------- main

export function render(ctx: CanvasRenderingContext2D, inp: RenderInput): void {
  const { world: w, layout, light, assets } = inp;
  const m = seasonAt(w.day);
  const sky = skyStops(light);
  const lit = makeLit(light);
  const time = w.time;

  drawSky(ctx, layout, sky);
  drawStars(ctx, assets, light, time);
  drawSunMoon(ctx, layout, light, w.hours);
  drawClouds(ctx, assets, layout, sky, light, time);
  drawFuji(ctx, layout, sky, light, m);
  drawRidge(ctx, assets.ridgeFar, layout, css(lit(mix(sky.mid, [116, 134, 168], 0.6)), 0.9), css(lit(mix(sky.mid, [150, 160, 185], 0.45)), 0.9));
  drawRidge(ctx, assets.ridgeNear, layout, css(lit(mix(sky.mid, [86, 110, 100], 0.62)), 0.95), css(lit(mix(sky.mid, [120, 140, 120], 0.4)), 0.95));
  drawPagoda(ctx, layout, sky, light);
  for (const b of w.birds) drawBird(ctx, b, lit, time);

  drawGround(ctx, assets, layout, light, m, sky);
  drawTorii(ctx, layout, lit);
  drawPond(ctx, layout, light, m, sky);

  // Everything under the water surface, clipped to the pond.
  ctx.save();
  pondPath(ctx, layout);
  ctx.clip();
  drawKoi(ctx, w, layout, lit);
  for (const p of w.plants) {
    if (speciesById.get(p.sp)?.inPond === true) drawPlant(ctx, p, w, layout, lit, m, false);
  }
  drawRipples(ctx, layout, lit, sky, light, time);
  ctx.restore();

  drawStones(ctx, assets, layout, lit);

  const items: ({ ny: number; plant: Plant } | { ny: number; deer: Deer })[] = [];
  for (const p of w.plants) {
    if (speciesById.get(p.sp)?.inPond !== true) items.push({ ny: p.ny, plant: p });
  }
  if (w.deer !== null) items.push({ ny: w.deer.y / layout.h, deer: w.deer });
  items.sort((a, b) => a.ny - b.ny);
  for (const it of items) {
    if ('plant' in it) drawPlant(ctx, it.plant, w, layout, lit, m, true);
    else drawDeer(ctx, it.deer, lit);
  }

  for (const b of w.butterflies) drawButterfly(ctx, b, lit, time);
  drawParticles(ctx, w, lit);
  drawFireflies(ctx, w, time);

  if (light.night > 0.01) {
    ctx.fillStyle = `rgba(12,16,44,${(light.night * 0.3).toFixed(3)})`;
    ctx.fillRect(0, 0, layout.w, layout.h);
  }
  if (light.warm > 0.02) {
    ctx.fillStyle = `rgba(255,166,100,${(light.warm * 0.07).toFixed(3)})`;
    ctx.fillRect(0, 0, layout.w, layout.h);
  }
  ctx.fillStyle = assets.vignette;
  ctx.fillRect(0, 0, layout.w, layout.h);

  // Hover label: species and how far along this plant is.
  if (w.hoverId >= 0) {
    const p = w.plants.find((q) => q.id === w.hoverId);
    const sp = p !== undefined ? speciesById.get(p.sp) : undefined;
    if (p !== undefined && sp !== undefined) {
      const pct = Math.min(100, Math.round((100 * p.age) / sp.matureHours));
      const s = scaleAt(layout, p.ny);
      const label = `${sp.jp} ${sp.en} · ${pct}%`;
      ctx.font = '13px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
      const tw = ctx.measureText(label).width;
      const bx = Math.min(layout.w - tw - 26, Math.max(8, p.nx * layout.w - tw / 2 - 9));
      const by = Math.max(8, p.ny * layout.h - 96 * s - 30);
      ctx.fillStyle = 'rgba(247,242,230,0.92)';
      rr(ctx, bx, by, tw + 18, 24, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(94,74,52,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#2b2318';
      ctx.fillText(label, bx + 9, by + 16.5);
    }
  }

  // Drag ghost.
  if (w.drag !== null) {
    const sp = speciesById.get(w.drag.sp);
    if (sp !== undefined) {
      const ny = clamp01(w.drag.y / layout.h);
      const s = scaleAt(layout, ny);
      ctx.strokeStyle = w.drag.valid ? 'rgba(140,205,130,0.9)' : 'rgba(224,96,80,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.ellipse(w.drag.x, w.drag.y, 20 * s, 7 * s, 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.translate(w.drag.x, w.drag.y);
      ctx.scale(s, s);
      sp.draw(ctx, { seed: 7, t: 0.6, time, wind: windAt(time), lit, season: m });
      ctx.restore();
    }
  }
}