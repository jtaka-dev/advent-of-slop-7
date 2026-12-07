// The year: where we are between the seasons, as smooth weights.

import { circDist } from './color';

export interface SeasonMix {
  spring: number;
  summer: number;
  autumn: number;
  winter: number;
  doy: number; // day of year, 0..365
}

const CENTERS = { spring: 80, summer: 172, autumn: 264, winter: 356 } as const;
const WINDOW = 75;
export function seasonMix(day: number): SeasonMix {
  const doy = ((day % 365) + 365) % 365;
  const w = (c: number): number => Math.max(0, 1 - circDist(doy, c) / WINDOW);
  let spring = w(CENTERS.spring);
  let summer = w(CENTERS.summer);
  let autumn = w(CENTERS.autumn);
  let winter = w(CENTERS.winter);
  const sum = spring + summer + autumn + winter || 1;
  spring /= sum;
  summer /= sum;
  autumn /= sum;
  winter /= sum;
  return { spring, summer, autumn, winter, doy };
}

// The garden's own calendar begins in early spring; the offset places day 0 there in the year.
export const SEASON_OFFSET = 78;

export const seasonAt = (day: number): SeasonMix => seasonMix(day + SEASON_OFFSET);

export const seasonName = (m: SeasonMix): { jp: string; en: string } => {
  if (m.spring >= m.summer && m.spring >= m.autumn && m.spring >= m.winter) return { jp: '春', en: 'Spring' };
  if (m.summer >= m.autumn && m.summer >= m.winter) return { jp: '夏', en: 'Summer' };
  if (m.autumn >= m.winter) return { jp: '秋', en: 'Autumn' };
  return { jp: '冬', en: 'Winter' };
};