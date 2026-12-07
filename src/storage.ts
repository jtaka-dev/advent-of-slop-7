// The garden lives in localStorage so a reload keeps what you planted.

import type { SaveData } from './types';

const KEY = 'aoss-day7-garden-v1';

export function loadGarden(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const d = JSON.parse(raw) as SaveData;
    if (d.v !== 1 || !Array.isArray(d.plants)) return null;
    return d;
  } catch {
    return null;
  }
}

export function saveGarden(d: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    // Storage can be full or blocked; the garden just won't survive a reload.
  }
}

export function forgetGarden(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}