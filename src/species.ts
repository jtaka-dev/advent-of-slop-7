// The plants. Every species draws itself in local coordinates: base at (0, 0), growing
// towards negative y. The caller translates to the plant's spot and scales by depth.
// Drawing is deterministic: each plant re-seeds from its own `seed` every frame.

import { css, mix, window365, clamp01, circDist, type RGB } from './color';
import { mulberry32, hashStr, type Rng } from './rng';
import { seasonMix, type SeasonMix } from './seasons';

export type { SeasonMix };
export { seasonMix };

const TAU = Math.PI * 2;

export interface DrawCtx {
  seed: number;
  t: number; // growth 0..1
  time: number; // real seconds, drives sway
  wind: number; // signed gust, -1..1
  lit: (c: RGB) => RGB;
  season: SeasonMix;
}

export interface Species {
  id: string;
  jp: string;
  en: string;
  matureHours: number; // garden hours until full size
  inPond?: boolean;
  iconDoy: number; // day of year the tray icon shows the species at its best
  iconScale: number;
  draw(ctx: CanvasRenderingContext2D, d: DrawCtx): void;
}

const sub = (seed: number, path: number): Rng =>
  mulberry32((seed ^ Math.imul(path + 1, 2654435761)) >>> 0);

// ---------------------------------------------------------------- shared shapes

function cluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: RGB,
  alpha: number,
  rng: Rng,
  n: number,
): void {
  if (alpha <= 0.02 || r <= 0.5) return;
  ctx.fillStyle = css(color, Math.min(1, alpha));
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU;
    const rad = rng() * r * 0.55;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.75, r * (0.4 + rng() * 0.38), 0, TAU);
    ctx.fill();
  }
}

function blade(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ang: number,
  len: number,
  w: number,
  fill: string,
): void {
  const sx = Math.sin(ang);
  const cy = -Math.cos(ang);
  const tx = x + sx * len;
  const ty = y + cy * len;
  const px = -cy;
  const py = sx;
  const mx = x + sx * len * 0.5;
  const my = y + cy * len * 0.5;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(mx + px * w, my + py * w, tx, ty);
  ctx.quadraticCurveTo(mx - px * w, my - px * w, x, y);
  ctx.fill();
}

// ---------------------------------------------------------------- generic tree

interface TreeShape {
  bark: RGB;
  trunkH: number;
  trunkW: number;
  lean: number;
  limbs: number;
  spread: number;
  fall: number;
  depth: number;
  bend: number;
  crown: number;
  leaf: (m: SeasonMix) => { c: RGB; a: number };
  bloom?: { c: RGB; at: number; width: number; onBare: boolean };
}

function limb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ang: number,
  len: number,
  w: number,
  depth: number,
  path: number,
  sh: TreeShape,
  d: DrawCtx,
): void {
  const appear = clamp01((d.t - depth * 0.09) / 0.35);
  if (appear <= 0.02) return;
  const rr = sub(d.seed, path);
  const sway = Math.sin(d.time * 1.15 + x * 0.045 + depth * 1.9) * d.wind * 0.045 * (depth + 1);
  const a = ang + sway;
  const L = len * appear;
  const ex = x + Math.sin(a) * L;
  const ey = y - Math.cos(a) * L;
  const bend = (rr() - 0.5) * sh.bend * L;
  const px = Math.cos(a);
  const py = Math.sin(a);

  ctx.strokeStyle = css(d.lit(sh.bark));
  ctx.lineWidth = Math.max(0.55, w);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(
    x + Math.sin(a) * L * 0.5 + px * bend,
    y - Math.cos(a) * L * 0.5 + py * bend,
    ex,
    ey,
  );
  ctx.stroke();

  const leaf = sh.leaf(d.season);
  const bloomA = sh.bloom ? window365(d.season.doy, sh.bloom.at, sh.bloom.width) : 0;

  if (sh.bloom?.onBare && bloomA > 0.03 && depth >= 1) {
    const n = Math.round(bloomA * 4 * appear);
    ctx.fillStyle = css(d.lit(sh.bloom.c), 0.9);
    for (let i = 0; i < n; i++) {
      const f = 0.25 + rr() * 0.7;
      ctx.beginPath();
      ctx.arc(x + (ex - x) * f + (rr() - 0.5) * 4, y + (ey - y) * f + (rr() - 0.5) * 4, 1.4 + rr(), 0, TAU);
      ctx.fill();
    }
  }

  if (depth >= sh.depth) {
    const cr = (10 + L * 0.6) * sh.crown;
    if (leaf.a > 0.03) {
      const dim = sh.bloom && !sh.bloom.onBare ? 1 - bloomA * 0.55 : 1;
      cluster(ctx, ex, ey, cr, d.lit(leaf.c), leaf.a * appear * 0.85 * dim, rr, 6 + Math.floor(rr() * 3));
    }
    if (sh.bloom && bloomA > 0.03) {
      cluster(ctx, ex, ey, cr * 0.9, d.lit(sh.bloom.c), bloomA * appear * (sh.bloom.onBare ? 0.4 : 0.9), rr, 4);
    }
    return;
  }

  const kids = depth === 0 ? sh.limbs : rr() < 0.3 ? 3 : 2;
  for (let i = 0; i < kids; i++) {
    const frac = kids === 1 ? 0.5 : i / (kids - 1);
    const ca = a + (frac - 0.5) * 2 * sh.spread * (0.55 + rr() * 0.8);
    limb(ctx, ex, ey, ca, L * sh.fall * (0.72 + rr() * 0.5), w * 0.62, depth + 1, path * 8 + i + 1, sh, d);
  }
}

function drawTree(ctx: CanvasRenderingContext2D, d: DrawCtx, sh: TreeShape): void {
  ctx.lineCap = 'round';
  const grow = 0.3 + 0.7 * d.t;
  limb(ctx, 0, 0, sh.lean, sh.trunkH * grow, sh.trunkW * (0.45 + 0.55 * d.t), 0, 0, sh, d);
}

// Seasonal colour tracks: colour and density per season, mixed by the year position.
type Seasonal = (m: SeasonMix) => { c: RGB; a: number };

const four = (
  sp: RGB,
  su: RGB,
  au: RGB,
  wi: RGB,
  al: readonly [number, number, number, number],
): Seasonal => (m) => ({
  c: [
    sp[0] * m.spring + su[0] * m.summer + au[0] * m.autumn + wi[0] * m.winter,
    sp[1] * m.spring + su[1] * m.summer + au[1] * m.autumn + wi[1] * m.winter,
    sp[2] * m.spring + su[2] * m.summer + au[2] * m.autumn + wi[2] * m.winter,
  ],
  a: al[0] * m.spring + al[1] * m.summer + al[2] * m.autumn + al[3] * m.winter,
});

// ---------------------------------------------------------------- species shapes

const SAKURA: TreeShape = {
  bark: [88, 64, 60],
  trunkH: 60,
  trunkW: 7,
  lean: 0.05,
  limbs: 3,
  spread: 0.95,
  fall: 0.72,
  depth: 4,
  bend: 0.3,
  crown: 1.3,
  leaf: four([164, 198, 124], [126, 172, 98], [218, 168, 80], [0, 0, 0], [0.9, 0.95, 0.85, 0]),
  bloom: { c: [247, 198, 210], at: 82, width: 45, onBare: false },
};

const KAERE: TreeShape = {
  bark: [98, 80, 68],
  trunkH: 52,
  trunkW: 6.5,
  lean: -0.04,
  limbs: 4,
  spread: 1.05,
  fall: 0.7,
  depth: 4,
  bend: 0.32,
  crown: 1.25,
  leaf: four([186, 192, 96], [92, 148, 76], [222, 84, 44], [0, 0, 0], [0.85, 0.95, 0.95, 0]),
};

const UME: TreeShape = {
  bark: [72, 58, 54],
  trunkH: 46,
  trunkW: 5.5,
  lean: 0.1,
  limbs: 3,
  spread: 1.2,
  fall: 0.8,
  depth: 4,
  bend: 0.5,
  crown: 1,
  leaf: four([150, 180, 110], [112, 160, 94], [206, 168, 84], [0, 0, 0], [0.7, 0.9, 0.8, 0]),
  bloom: { c: [249, 226, 230], at: 30, width: 42, onBare: true },
};

function drawPine(ctx: CanvasRenderingContext2D, d: DrawCtx): void {
  const grow = 0.3 + 0.7 * d.t;
  const H = 92 * grow;
  const rr = sub(d.seed, 99);
  const lean = (rr() - 0.5) * 0.36;
  const bark = d.lit([96, 78, 62]);
  const topX = Math.sin(lean) * H * 0.5;
  const topY = -H;
  ctx.lineCap = 'round';
  ctx.strokeStyle = css(bark);
  ctx.lineWidth = 5.5 * (0.5 + 0.5 * d.t);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(topX * 0.4, -H * 0.55, topX, topY);
  ctx.stroke();

  let green: RGB = [56, 102, 70];
  green = mix(green, [122, 142, 130], d.season.winter * 0.25);
  const pads = 2 + Math.floor(d.t * 3.2);
  for (let i = 0; i < pads; i++) {
    const frac = pads === 1 ? 0.75 : 0.38 + 0.62 * (i / (pads - 1));
    const sway = Math.sin(d.time * 0.9 + i * 2.1) * d.wind * 2.2;
    const cx = topX * frac + sway;
    const cy = topY * frac + 6;
    ctx.strokeStyle = css(bark);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(topX * frac * 0.85, cy + 9);
    ctx.lineTo(cx, cy);
    ctx.stroke();
    const scale = (0.55 + 0.45 * d.t) * (1.25 - frac * 0.55);
    for (let j = 0; j < 6; j++) {
      const ox = (rr() - 0.5) * 34 * scale;
      const oy = (rr() - 0.5) * 7 * scale;
      const rx = (15 + rr() * 14) * scale;
      ctx.fillStyle = css(d.lit(mix(green, [30, 60, 44], rr() * 0.4)), 0.92);
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + oy, rx, rx * 0.24, 0, 0, TAU);
      ctx.fill();
    }
  }
}

function drawBamboo(ctx: CanvasRenderingContext2D, d: DrawCtx): void {
  const culms = 3 + Math.floor(d.t * 4);
  const grow = 0.35 + 0.65 * d.t;
  let culmC: RGB = [122, 166, 86];
  culmC = mix(culmC, [178, 176, 116], d.season.winter * 0.55);
  let leafC: RGB = [124, 176, 88];
  leafC = mix(leafC, [150, 148, 108], d.season.winter * 0.5);
  ctx.lineCap = 'round';
  for (let c = 0; c < culms; c++) {
    const rr = sub(d.seed, c + 1);
    const bx = (rr() - 0.5) * 26;
    const H = (58 + rr() * 48) * grow;
    const lean = (rr() - 0.5) * 0.24;
    const segH = 12 + rr() * 5;
    const nSeg = Math.max(1, Math.round(H / segH));
    const sway = Math.sin(d.time * 1.3 + c * 1.7) * d.wind * 0.05;
    const lw = 3.6 - c * 0.2;
    ctx.strokeStyle = css(d.lit(culmC));
    let px = bx;
    let py = 0;
    for (let s = 1; s <= nSeg; s++) {
      const f = s / nSeg;
      const nx = bx + Math.sin(lean + sway) * H * f + sway * 14 * f * f;
      const ny = -H * f;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      ctx.lineWidth = lw + 1.1;
      ctx.beginPath();
      ctx.moveTo(nx - 2.4, ny);
      ctx.lineTo(nx + 2.4, ny);
      ctx.stroke();
      px = nx;
      py = ny;
    }
    const clusters = 2 + Math.floor(d.t * 2);
    for (let k = 0; k < clusters; k++) {
      const f = clusters === 1 ? 1 : 0.62 + 0.38 * (k / (clusters - 1));
      const lx = bx + Math.sin(lean + sway) * H * f + sway * 14 * f * f;
      const ly = -H * f;
      const leaves = 3 + Math.floor(rr() * 3);
      for (let j = 0; j < leaves; j++) {
        const side = j % 2 === 0 ? 1 : -1;
        const la = side * (1.05 + rr() * 1.15) + sway * 2;
        blade(ctx, lx, ly, la, (11 + rr() * 9) * (0.5 + 0.5 * d.t), 2.6, css(d.lit(leafC), 0.9));
      }
    }
  }
}

function drawAzalea(ctx: CanvasRenderingContext2D, d: DrawCtx): void {
  const n = 5 + Math.floor(d.t * 5);
  const grow = 0.4 + 0.6 * d.t;
  const bark = d.lit([112, 90, 72]);
  const m = d.season;
  let leafC: RGB = [84, 138, 78];
  leafC = mix(leafC, [150, 140, 88], m.autumn * 0.6);
  leafC = mix(leafC, [92, 118, 88], m.winter * 0.5);
  const leafA = 0.55 + 0.4 * (1 - m.winter * 0.5);
  const bloomA = window365(m.doy, 96, 42);
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const rr = sub(d.seed, i + 1);
    const side = i % 2 === 0 ? 1 : -1;
    const spread = 0.35 + (n === 1 ? 0.5 : i / (n - 1)) * 0.95;
    const ang = side * spread * (0.7 + rr() * 0.5);
    const len = (24 + rr() * 22) * grow;
    const sway = Math.sin(d.time * 1.4 + i * 2.3) * d.wind * 0.06;
    const a = ang + sway;
    const ex = Math.sin(a) * len;
    const ey = -Math.cos(a) * len * 0.9 - 4;
    ctx.strokeStyle = css(bark);
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.quadraticCurveTo(ex * 0.4, ey * 0.75, ex, ey);
    ctx.stroke();
    cluster(ctx, ex, ey, 8 + rr() * 5, d.lit(leafC), leafA * (0.4 + 0.6 * d.t), rr, 4);
    if (bloomA > 0.03) {
      cluster(
        ctx,
        ex,
        ey - 2,
        6 + rr() * 4,
        d.lit([236, 118, 152]),
        bloomA * 0.95,
        rr,
        3 + Math.round(bloomA * 3),
      );
    }
  }
}

function drawReed(ctx: CanvasRenderingContext2D, d: DrawCtx): void {
  const n = 7 + Math.floor(d.t * 9);
  const grow = 0.4 + 0.6 * d.t;
  const m = d.season;
  let c: RGB = [138, 170, 102];
  c = mix(c, [206, 178, 110], m.autumn);
  c = mix(c, [198, 188, 162], m.winter);
  const plumeA = Math.max(m.autumn, m.winter * 0.8);
  for (let i = 0; i < n; i++) {
    const rr = sub(d.seed, i + 1);
    const bx = (rr() - 0.5) * 12;
    const side = rr() < 0.5 ? -1 : 1;
    const ang = side * (0.15 + rr() * 0.85);
    const len = (34 + rr() * 30) * grow;
    const sway = Math.sin(d.time * 1.7 + i * 1.9) * d.wind * 0.22;
    const a = ang + sway;
    const ex = bx + Math.sin(a) * len;
    const ey = -Math.cos(a) * len;
    ctx.strokeStyle = css(d.lit(c), 0.9);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(bx, 0);
    ctx.quadraticCurveTo(bx + Math.sin(a) * len * 0.4 + side * 3, -Math.cos(a) * len * 0.55, ex, ey);
    ctx.stroke();
    if (plumeA > 0.25 && rr() < 0.55) {
      ctx.fillStyle = css(d.lit(m.winter > m.autumn ? [232, 228, 216] : [226, 212, 182]), 0.9);
      ctx.beginPath();
      ctx.ellipse(ex, ey - 3, 2.1, 5.5, a * 0.4, 0, TAU);
      ctx.fill();
    }
  }
}

function drawLotus(ctx: CanvasRenderingContext2D, d: DrawCtx): void {
  const n = 2 + Math.floor(d.t * 4);
  const m = d.season;
  const grow = 0.5 + 0.5 * d.t;
  const bloomA = window365(m.doy, 178, 36) * (1 - m.winter);
  const wither = m.winter;
  for (let i = 0; i < n; i++) {
    const rr = sub(d.seed, i + 1);
    const dx = (rr() - 0.5) * 40;
    const dy = (rr() - 0.5) * 12;
    const rx = (7 + rr() * 6) * grow;
    let c: RGB = [74, 136, 96];
    c = mix(c, [120, 160, 108], m.spring * 0.6);
    c = mix(c, [148, 116, 84], wither * 0.85);
    const a = 0.9 - wither * 0.15;
    ctx.strokeStyle = css(d.lit([60, 100, 70]), 0.4);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(dx, dy + 2);
    ctx.lineTo(dx + (rr() - 0.5) * 4, dy + 12);
    ctx.stroke();
    ctx.fillStyle = css(d.lit(c), a);
    ctx.beginPath();
    ctx.ellipse(dx, dy, rx, rx * 0.36, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = css(d.lit(mix(c, [230, 240, 230], 0.5)), a * 0.5);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(dx + rx * 0.8, dy - rx * 0.2);
    ctx.stroke();
    if (bloomA > 0.05 && i === 0) {
      const fx = dx + 4;
      const fy = dy - 14 * grow;
      ctx.strokeStyle = css(d.lit([86, 128, 84]), 0.8);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.quadraticCurveTo(dx + 2, dy - 8, fx, fy);
      ctx.stroke();
      ctx.fillStyle = css(d.lit([244, 166, 190]), bloomA);
      for (let p = 0; p < 5; p++) {
        const pa = -Math.PI / 2 + (p - 2) * 0.5;
        ctx.beginPath();
        ctx.ellipse(fx + Math.cos(pa) * 3.4, fy + Math.sin(pa) * 2.6, 3.6, 2.2, pa + Math.PI / 2, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = css(d.lit([246, 214, 120]), bloomA);
      ctx.beginPath();
      ctx.arc(fx, fy - 1, 1.8, 0, TAU);
      ctx.fill();
    }
  }
}

// ---------------------------------------------------------------- registry

export const SPECIES: Species[] = [
  {
    id: 'sakura', jp: '桜', en: 'Cherry', matureHours: 60, iconDoy: 82, iconScale: 0.36,
    draw: (ctx, d) => drawTree(ctx, d, SAKURA),
  },
  {
    id: 'kaede', jp: '紅葉', en: 'Maple', matureHours: 72, iconDoy: 264, iconScale: 0.38,
    draw: (ctx, d) => drawTree(ctx, d, KAERE),
  },
  {
    id: 'matsu', jp: '松', en: 'Pine', matureHours: 96, iconDoy: 172, iconScale: 0.36,
    draw: drawPine,
  },
  {
    id: 'ume', jp: '梅', en: 'Plum', matureHours: 72, iconDoy: 30, iconScale: 0.4,
    draw: (ctx, d) => drawTree(ctx, d, UME),
  },
  {
    id: 'take', jp: '竹', en: 'Bamboo', matureHours: 14, iconDoy: 172, iconScale: 0.4,
    draw: drawBamboo,
  },
  {
    id: 'tsutsuji', jp: '躑躅', en: 'Azalea', matureHours: 30, iconDoy: 96, iconScale: 0.55,
    draw: drawAzalea,
  },
  {
    id: 'ashi', jp: '葦', en: 'Reeds', matureHours: 10, iconDoy: 264, iconScale: 0.5,
    draw: drawReed,
  },
  {
    id: 'hasu', jp: '蓮', en: 'Lotus', matureHours: 18, inPond: true, iconDoy: 178, iconScale: 0.7,
    draw: drawLotus,
  },
];

export const speciesById: ReadonlyMap<string, Species> = new Map(SPECIES.map((s) => [s.id, s]));

// Tray icon: the species at full growth, in its best season, under plain daylight.
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  sp: Species,
  w: number,
  h: number,
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h - 5);
  ctx.scale(sp.iconScale, sp.iconScale);
  sp.draw(ctx, {
    seed: hashStr(sp.id + '-icon'),
    t: 1,
    time: 0,
    wind: 0.2,
    lit: (c) => c,
    season: seasonMix(sp.iconDoy),
  });
  ctx.restore();
}

// Re-exported for the renderer, which spawns seasonal particles.
export { circDist };