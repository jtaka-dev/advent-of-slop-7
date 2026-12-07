// The light of the day: how dark it is, how golden the edges, and the sky colours.

import { clamp01, gauss, mix, smoothstep, type RGB } from './color';
import type { Light } from './types';

export const lightAt = (hours: number): Light => {
  const h = ((hours % 24) + 24) % 24;
  const night = clamp01(1 - smoothstep(4.8, 7.4, h) + smoothstep(17.4, 20.4, h));
  const warm = Math.min(1, gauss(h, 6.3, 1.15) + gauss(h, 18.3, 1.35));
  return { night, warm };
};

const NIGHT_TOP: RGB = [9, 12, 34];
const NIGHT_MID: RGB = [26, 34, 74];
const NIGHT_BOT: RGB = [56, 64, 108];
const DAY_TOP: RGB = [104, 158, 214];
const DAY_MID: RGB = [170, 205, 231];
const DAY_BOT: RGB = [233, 226, 202];
const DUSK_TOP: RGB = [128, 108, 156];
const DUSK_MID: RGB = [238, 142, 98];
const DUSK_BOT: RGB = [248, 178, 112];

export interface SkyStops {
  top: RGB;
  mid: RGB;
  bot: RGB;
}

export const skyStops = (light: Light): SkyStops => {
  const day = 1 - light.night;
  let top = mix(NIGHT_TOP, DAY_TOP, day);
  let mid = mix(NIGHT_MID, DAY_MID, day);
  let bot = mix(NIGHT_BOT, DAY_BOT, day);
  const warm = light.warm;
  top = mix(top, DUSK_TOP, warm * 0.3);
  mid = mix(mid, DUSK_MID, warm * 0.55);
  bot = mix(bot, DUSK_BOT, warm * 0.7);
  return { top, mid, bot };
};

const NIGHT_TINT: RGB = [26, 32, 74];
const WARM_TINT: RGB = [255, 188, 122];

// Colours for everything that sits in the scene: darken and blue-shift at night,
// warm the highlights at dawn and dusk.
export const makeLit = (light: Light): ((c: RGB) => RGB) => {
  const nightMix = light.night * 0.5;
  const warmMix = light.warm * 0.15 * (1 - light.night * 0.5);
  return (c: RGB): RGB => mix(mix(c, NIGHT_TINT, nightMix), WARM_TINT, warmMix);
};

// The sun crosses the sky between roughly 5.8 and 18.4; the moon takes the night shift.
export function arcPos(p: number, w: number, horizon: number): { x: number; y: number } {
  return {
    x: w * (0.08 + 0.84 * p),
    y: horizon - Math.sin(Math.PI * p) * (horizon * 0.82) - 10,
  };
}

export const sunP = (hours: number): number => (((hours % 24) + 24) % 24 - 5.8) / 12.6;
export const moonP = (hours: number): number => ((((hours + 24 - 17.2) % 24)) ) / 12.8;