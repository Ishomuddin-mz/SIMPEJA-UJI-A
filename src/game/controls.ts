import type { CSSProperties } from "react";

interface Control {
  name: string;
  /** Width and height in pixels at 100%. */
  size: number;
  /** Larger size for tablets and desktops. */
  wide?: number;
}

/** Everything on screen that players can move, resize, fade or hide. */
export const CONTROLS = {
  stick: { name: "Joystick", size: 136 },
  jump: { name: "Lompat", size: 88 },
  action: { name: "Buka kotak", size: 88 },
  map: { name: "Peta", size: 112, wide: 176 },
  greet: { name: "Sapa teman", size: 46 },
  invite: { name: "Undang teman", size: 46 },
  fullscreen: { name: "Layar penuh", size: 46 },
  ranking: { name: "Peringkat", size: 46 },
  settings: { name: "Pengaturan", size: 46 },
} satisfies Record<string, Control>;

export type ControlId = keyof typeof CONTROLS;
export const CONTROL_IDS = Object.keys(CONTROLS) as ControlId[];
export const SIZE_RANGE = [50, 200] as const;
export const FADE_RANGE = [0, 85] as const;

/**
 * Position as distance from the nearest corner, so a layout made on one phone
 * still makes sense on another screen.
 */
export interface Placement {
  right: boolean;
  bottom: boolean;
  dx: number;
  dy: number;
  /** Percent of the normal size. */
  size: number;
  /** Transparency in percent. */
  fade: number;
  shown: boolean;
}

export type Layout = Record<ControlId, Placement>;

const at = (right: boolean, bottom: boolean, dx: number, dy: number, fade = 0): Placement => ({
  right,
  bottom,
  dx,
  dy,
  size: 100,
  fade,
  shown: true,
});

export const DEFAULT_LAYOUT: Layout = {
  stick: at(false, true, 18, 14, 20),
  jump: at(true, true, 14, 12, 10),
  action: at(true, true, 114, 6),
  map: at(true, false, 0, 56),
  settings: at(true, false, 0, 0),
  ranking: at(true, false, 53, 0),
  fullscreen: at(true, false, 106, 0),
  invite: at(true, false, 159, 0),
  greet: at(true, false, 212, 0),
};

const clamp = (value: unknown, [min, max]: readonly [number, number], fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Repairs a stored layout that is incomplete or comes from an older version. */
export function cleanLayout(value: unknown): Layout {
  const saved = (value ?? {}) as Partial<Record<ControlId, Partial<Placement>>>;
  const result = { ...DEFAULT_LAYOUT };
  for (const id of CONTROL_IDS) {
    const base = DEFAULT_LAYOUT[id];
    const item = saved[id] ?? {};
    result[id] = {
      right: typeof item.right === "boolean" ? item.right : base.right,
      bottom: typeof item.bottom === "boolean" ? item.bottom : base.bottom,
      dx: clamp(item.dx, [0, 4000], base.dx),
      dy: clamp(item.dy, [0, 4000], base.dy),
      size: clamp(item.size, SIZE_RANGE, base.size),
      fade: clamp(item.fade, FADE_RANGE, base.fade),
      // Settings must stay reachable, otherwise nothing could be turned back on.
      shown: id === "settings" || (typeof item.shown === "boolean" ? item.shown : base.shown),
    };
  }
  return result;
}

export function controlSize(id: ControlId, { size }: Placement, wide: boolean): number {
  const control: Control = CONTROLS[id];
  return Math.round(((wide && control.wide) || control.size) * (size / 100));
}

/** Pins a control to its corner without letting it leave a smaller screen. */
export function controlStyle({ right, bottom, dx, dy }: Placement, px: number): CSSProperties {
  return {
    width: px,
    height: px,
    [right ? "right" : "left"]: `clamp(0px, ${dx}px, calc(100% - ${px}px))`,
    [bottom ? "bottom" : "top"]: `clamp(0px, ${dy}px, calc(100% - ${px}px))`,
  };
}
