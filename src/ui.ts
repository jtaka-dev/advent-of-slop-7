// The tray of plants, the clock and time controls, and the little round buttons.

import { drawIcon, SPECIES, speciesById } from './species';
import { seasonAt, seasonName } from './seasons';
import type { World } from './world';

export interface UiHooks {
  onSelect(sp: string): void;
  onDropStart(sp: string): void;
  onDropMove(x: number, y: number): void;
  onDropEnd(x: number, y: number): void;
  onDropCancel(): void;
  onSpeed(v: number): void;
  onTogglePause(): boolean;
  onMuteToggle(): boolean;
  onClear(): void;
  onSeason(doy: number): void;
}

export interface Ui {
  updateClock(w: World): void;
  toast(msg: string): void;
  setSelected(sp: string | null): void;
  setPaused(p: boolean): void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`missing #${id}`);
  return el as T;
}

function makeGhost(spId: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 60;
  cv.height = 66;
  cv.id = 'ghost';
  const sp = speciesById.get(spId);
  const c = cv.getContext('2d');
  if (sp !== undefined && c !== null) drawIcon(c, sp, 60, 66);
  return cv;
}

function wireDrag(btn: HTMLButtonElement, spId: string, hooks: UiHooks): void {
  let dragging = false;
  let moved = false;
  let sx = 0;
  let sy = 0;
  let ghost: HTMLCanvasElement | null = null;

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    dragging = true;
    moved = false;
    sx = e.clientX;
    sy = e.clientY;
  });
  btn.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    if (!moved && Math.hypot(e.clientX - sx, e.clientY - sy) > 7) {
      moved = true;
      hooks.onDropStart(spId);
      ghost = makeGhost(spId);
      document.body.append(ghost);
    }
    if (moved && ghost !== null) {
      ghost.style.left = `${e.clientX}px`;
      ghost.style.top = `${e.clientY}px`;
      hooks.onDropMove(e.clientX, e.clientY);
    }
  });
  const end = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      ghost?.remove();
      ghost = null;
      hooks.onDropEnd(e.clientX, e.clientY);
    } else {
      hooks.onSelect(spId);
    }
    moved = false;
  };
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', () => {
    const wasMoving = moved;
    dragging = false;
    moved = false;
    ghost?.remove();
    ghost = null;
    if (wasMoving) hooks.onDropCancel();
  });
}

// Classic speaker glyphs: waves when on, a cross when muted.
const SOUND_ON =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3z"/><path fill="currentColor" d="M16.5 12c0-1.77-1-3.29-2.5-4.03v8.05c1.5-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.97-7.86-7-8.77z"/></svg>';
const SOUND_OFF =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3z"/><path stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" d="M16 9.5l5 5m0-5l-5 5"/></svg>';

export function buildUi(hooks: UiHooks, initialMuted: boolean): Ui {
  const palette = byId<HTMLDivElement>('palette');
  const clockEl = byId<HTMLSpanElement>('clock');
  const toastEl = byId<HTMLDivElement>('toast');
  const pauseBtn = byId<HTMLButtonElement>('btn-pause');
  const speedEl = byId<HTMLInputElement>('speed');
  const soundBtn = byId<HTMLButtonElement>('btn-sound');
  const clearBtn = byId<HTMLButtonElement>('btn-clear');

  let muted = initialMuted;
  let toastTimer = 0;
  const items = new Map<string, HTMLButtonElement>();

  for (const sp of SPECIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pal-item';
    btn.title = `${sp.en} ${sp.jp} — drag into the garden, or click to select`;
    const cv = document.createElement('canvas');
    cv.width = 56;
    cv.height = 62;
    const cctx = cv.getContext('2d');
    if (cctx !== null) drawIcon(cctx, sp, 56, 62);
    const jp = document.createElement('span');
    jp.className = 'jp';
    jp.textContent = sp.jp;
    const en = document.createElement('span');
    en.className = 'en';
    en.textContent = sp.en;
    btn.append(cv, jp, en);
    palette.append(btn);
    items.set(sp.id, btn);
    wireDrag(btn, sp.id, hooks);
  }

  const setPaused = (p: boolean): void => {
    pauseBtn.textContent = p ? '▶' : '❚❚';
    pauseBtn.title = p ? 'Resume time' : 'Pause time';
    pauseBtn.setAttribute('aria-label', pauseBtn.title);
  };
  pauseBtn.addEventListener('click', () => setPaused(hooks.onTogglePause()));
  speedEl.addEventListener('input', () => hooks.onSpeed(Number(speedEl.value)));

  const setSound = (m: boolean): void => {
    muted = m;
    soundBtn.innerHTML = m ? SOUND_OFF : SOUND_ON;
    soundBtn.title = m ? 'Sound off' : 'Sound on';
    soundBtn.setAttribute('aria-label', soundBtn.title);
  };
  setSound(muted);
  soundBtn.addEventListener('click', () => setSound(hooks.onMuteToggle()));
  clearBtn.addEventListener('click', hooks.onClear);

  const toast = (msg: string): void => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2200);
  };


  const timePanel = byId<HTMLElement>('time-panel');
  const seasonBtns: HTMLButtonElement[] = [];
  const seasonDefs: [string, string, number][] = [
    ['春', 'Spring', 80],
    ['夏', 'Summer', 172],
    ['秋', 'Autumn', 264],
    ['冬', 'Winter', 356],
  ];
  for (const [jp, en, doy] of seasonDefs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn season-btn';
    b.textContent = jp;
    b.title = `Jump to ${en}`;
    b.setAttribute('aria-label', `Jump to ${en}`);
    b.addEventListener('click', () => hooks.onSeason(doy));
    timePanel.append(b);
    seasonBtns.push(b);
  }
  const updateClock = (w: World): void => {
    const hh = String(Math.floor(w.hours)).padStart(2, '0');
    const mm = String(Math.floor((w.hours % 1) * 60)).padStart(2, '0');
    const m = seasonAt(w.day);
    const sn = seasonName(m);
    clockEl.textContent = `Day ${w.day + 1} · ${hh}:${mm} · ${sn.jp} ${sn.en}`;
    const ws = [m.spring, m.summer, m.autumn, m.winter];
    const idx = ws.reduce((best, v, i, a) => (v > (a[best] ?? 0) ? i : best), 0);
    seasonBtns.forEach((b, i) => b.classList.toggle('sel', i === idx));
  };

  const setSelected = (sp: string | null): void => {
    for (const [id, btn] of items) btn.classList.toggle('sel', id === sp);
  };

  return { updateClock, toast, setSelected, setPaused };
}