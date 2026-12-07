// Small colour helpers. Colours are plain RGB triplets so they can be mixed cheaply.

export type RGB = readonly [number, number, number];

export const rgb = (r: number, g: number, b: number): RGB => [r, g, b];

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export const css = (c: RGB, alpha = 1): string =>
  alpha >= 1
    ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

export const gauss = (x: number, mu: number, sigma: number): number =>
  Math.exp(-((x - mu) * (x - mu)) / (2 * sigma * sigma));

// Circular distance over a year of 365 days.
export const circDist = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 365;
  return Math.min(d, 365 - d);
};

// 1 at `center`, fading to 0 at `width` days away, over the circular year.
export const window365 = (x: number, center: number, width: number): number => {
  const d = circDist(x, center);
  return d >= width ? 0 : smoothstep(0, 1, 1 - d / width);
};