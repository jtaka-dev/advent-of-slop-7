// Window geometry: where the horizon and the pond sit, and how big plants get with depth.

import { clamp01 } from './color';
import type { Layout } from './types';

export const HORIZON = 0.52;

export function buildLayout(w: number, h: number): Layout {
  const horizon = h * HORIZON;
  return {
    w,
    h,
    horizon,
    pond: {
      cx: w * 0.735,
      cy: horizon + (h - horizon) * 0.62,
      rx: Math.min(w * 0.17, 250),
      ry: Math.min(h * 0.075, 68),
    },
  };
}

// Plants nearer the bottom of the screen are closer to the viewer, so they are bigger.
export const scaleAt = (layout: Layout, ny: number): number => {
  const hz = layout.horizon / layout.h;
  return 0.5 + 0.75 * clamp01((ny - hz) / (1 - hz));
};

// Squared distance from the pond centre in ellipse units: < 1 is inside the water.
export const pondNorm = (layout: Layout, x: number, y: number): number => {
  const dx = (x - layout.pond.cx) / layout.pond.rx;
  const dy = (y - layout.pond.cy) / layout.pond.ry;
  return dx * dx + dy * dy;
};

// A point just inside the pond, in the direction of (x, y) from its centre.
export function nearestPondPoint(layout: Layout, x: number, y: number): { x: number; y: number } {
  const dx = x - layout.pond.cx;
  const dy = y - layout.pond.cy;
  const n = Math.sqrt(pondNorm(layout, x, y));
  if (n < 1e-6) return { x: layout.pond.cx, y: layout.pond.cy };
  const s = 0.8 / n;
  return { x: layout.pond.cx + dx * s, y: layout.pond.cy + dy * s };
}