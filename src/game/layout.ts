/*
 * The world is a circle cut into six equal slices: one start island and five
 * levels, so the map itself is a picture of sixths. Slices rise like a spiral
 * staircase towards the tower in the middle. Units are metres.
 */

export const SLICES = 6;
export const R_IN = 42;
export const R_OUT = 150;
/** Half the width of the water channel between two slices. */
export const HALF_GAP = 16;
export const CENTER_R = 24;
export const CENTER_Y = 18;
export const SLICE_Y = [3, 4.5, 6, 8, 10, 12];
/** Distance from the centre at which the path crosses channel k. */
export const CROSS_R = [105, 85, 112, 86, 108];

/** Ground colour of each slice, shared by the 3D world and the map. */
export const SLICE_COLORS = ["#7ccf5a", "#ffd45e", "#46ad5e", "#9a6340", "#f9a9c6", "#5d5768"];

const TAN30 = Math.tan(Math.PI / 6);
const EDGE = HALF_GAP / Math.cos(Math.PI / 6);

/** Local axes: `a` runs along the direction of play, `b` runs outwards. */
export interface Frame {
  x: number;
  z: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Rotation that turns local X into `a` and local Z towards the centre. */
  yaw: number;
}

function frame(theta: number, r: number): Frame {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return { x: c * r, z: s * r, ax: -s, az: c, bx: c, bz: s, yaw: Math.atan2(-c, -s) };
}

const theta = (slice: number) => Math.PI / 2 + (slice * Math.PI) / 3;

export const sliceFrames = Array.from({ length: SLICES }, (_, i) => frame(theta(i), 0));
export const crossFrames = CROSS_R.map((r, k) => frame(theta(k) + Math.PI / 6, r));

export type Point = [x: number, z: number];

export function place(f: Frame, a: number, b: number): Point {
  return [f.x + f.ax * a + f.bx * b, f.z + f.az * a + f.bz * b];
}

export function toLocal(f: Frame, x: number, z: number): Point {
  const dx = x - f.x;
  const dz = z - f.z;
  return [dx * f.ax + dz * f.az, dx * f.bx + dz * f.bz];
}

/** Rotation that makes an object's local +Z look along local direction (a, b). */
export function facing(f: Frame, a: number, b: number): number {
  return Math.atan2(f.ax * a + f.bx * b, f.az * a + f.bz * b);
}

export function sliceAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r < R_IN || r > R_OUT) return -1;
  const turn = Math.round((Math.atan2(z, x) - Math.PI / 2) / (Math.PI / 3));
  const i = ((turn % SLICES) + SLICES) % SLICES;
  const [t, along] = toLocal(sliceFrames[i], x, z);
  return Math.abs(t) <= along * TAN30 - EDGE ? i : -1;
}

export function groundHeight(x: number, z: number): number {
  if (x * x + z * z < CENTER_R * CENTER_R) return CENTER_Y;
  const i = sliceAt(x, z);
  return i < 0 ? -Infinity : SLICE_Y[i];
}

/** Corner points of a slice, used for the 3D ground and for the map. */
export function sliceOutline(slice: number, grow = 0): Point[] {
  const gap = HALF_GAP - grow;
  const outer = R_OUT + grow;
  const inner = R_IN - grow;
  const wide = Math.PI / 6 - Math.asin(gap / outer);
  const narrow = Math.PI / 6 - Math.asin(gap / inner);
  const points: Point[] = [];
  const arc = (r: number, from: number, to: number, steps: number) => {
    for (let i = 0; i <= steps; i++) {
      const angle = theta(slice) + from + ((to - from) * i) / steps;
      points.push([Math.cos(angle) * r, Math.sin(angle) * r]);
    }
  };
  arc(outer, -wide, wide, 26);
  arc(inner, narrow, -narrow, 5);
  return points;
}

/* ---------- Question stations ---------- */

export interface Slot {
  /** Position inside the slice: along play direction and distance from centre. */
  t: number;
  r: number;
  /** Height above the slice ground. */
  h: number;
  /** Direction players arrive from. */
  face: [number, number];
  /** Where the climb begins, for stations on top of a tower. */
  climb?: [number, number];
}

/** Four possible stations per level; small question sets only use the first ones. */
export const SLOTS: Slot[][] = [
  [
    { t: -12, r: 118, h: 0, face: [-0.86, -0.5] },
    { t: 9, r: 84, h: 5.2, face: [-1, 0.1], climb: [-17, 90] },
    { t: 28, r: 122, h: 0, face: [-0.7, -0.7] },
    { t: -31, r: 137, h: 0, face: [0.2, -1] },
  ],
  [
    { t: -6, r: 74, h: 0, face: [-0.95, 0.3] },
    { t: 12, r: 118, h: 7.5, face: [-1, -0.1], climb: [-18, 109] },
    { t: -31, r: 124, h: 0, face: [0, -1] },
    { t: 38, r: 136, h: 0, face: [-0.5, -0.85] },
  ],
  [
    { t: -22, r: 126, h: 0, face: [-0.75, -0.66] },
    { t: 8, r: 92, h: 8.4, face: [-1, 0.05], climb: [-20, 97] },
    { t: 30, r: 126, h: 0, face: [-0.8, -0.6] },
    { t: 3, r: 138, h: 0, face: [-0.9, -0.4] },
  ],
  [
    { t: -6, r: 74, h: 0, face: [-0.95, 0.3] },
    { t: 10, r: 116, h: 10.4, face: [-1, 0.2], climb: [-20.5, 106] },
    { t: -31, r: 124, h: 0, face: [0, -1] },
    { t: 38, r: 136, h: 0, face: [-0.5, -0.85] },
  ],
  [
    { t: -30, r: 121, h: 0, face: [-0.5, -0.86] },
    { t: 10, r: 114, h: 14, face: [0.5, 0.87], climb: [-19.5, 110] },
    { t: 0, r: 72, h: 0, face: [-1, 0.2] },
    { t: 45, r: 133, h: 0, face: [-0.7, -0.7] },
  ],
];

export const VOLCANO = {
  t: 10,
  r: 114,
  layers: [
    { radius: 25, top: 2.8 },
    { radius: 21.4, top: 5.6 },
    { radius: 17.8, top: 8.4 },
    { radius: 14.2, top: 11.2 },
    { radius: 11, top: 14 },
  ],
};

export const SPAWN = { t: 0, r: 97 };

/* ---------- Checkpoints ---------- */

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** Direction to face after appearing here. */
  yaw: number;
}

function spot(f: Frame, a: number, b: number, y: number, look: [number, number] = [1, 0]): Spot {
  const [x, z] = place(f, a, b);
  return { x, y, z, yaw: facing(f, look[0], look[1]) };
}

export const START_SPOT = spot(sliceFrames[0], SPAWN.t, SPAWN.r, SLICE_Y[0]);
/** Just past the gate of channel k. */
export const exitSpots = crossFrames.map((f, k) => spot(f, -HALF_GAP - 1.2, 0, SLICE_Y[k]));
/** First safe ground after channel k. */
export const entrySpots = crossFrames.map((f, k) => spot(f, HALF_GAP + 3, 0, SLICE_Y[k + 1]));
export const climbSpots = SLOTS.map((slots, level) => {
  const [t, r] = slots[1].climb!;
  return spot(sliceFrames[level + 1], t - 2.5, r, SLICE_Y[level + 1], [slots[1].t - t, slots[1].r - r]);
});
export const TOWER_SPOT: Spot = { x: 0, y: CENTER_Y, z: 14, yaw: Math.PI };
