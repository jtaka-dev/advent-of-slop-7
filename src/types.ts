// Shapes shared between the simulation, the renderer and the UI.

export interface Plant {
  id: number;
  sp: string; // species id
  nx: number; // 0..1 across the window
  ny: number; // 0..1 down the window
  age: number; // garden hours lived
  seed: number;
  matured: boolean;
}

export interface Pond {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface Layout {
  w: number;
  h: number;
  horizon: number;
  pond: Pond;
}

export interface Light {
  night: number; // 0 full day .. 1 full night
  warm: number; // 0..1 dawn/dusk golden hour
}

export interface DragState {
  sp: string;
  x: number; // css pixels
  y: number;
  valid: boolean;
}

export interface SavePlant {
  sp: string;
  nx: number;
  ny: number;
  age: number;
  seed: number;
  matured: boolean;
}

export interface SaveData {
  v: 1;
  hours: number;
  day: number;
  muted: boolean;
  plants: SavePlant[];
}