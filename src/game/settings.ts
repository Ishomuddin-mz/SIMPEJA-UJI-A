import { useSyncExternalStore } from "react";
import { readJson, writeItem } from "@/lib/storage";
import type { TrackId } from "@/lib/tracks";
import { cleanLayout, DEFAULT_LAYOUT, type Layout } from "./controls";

export type Quality = "auto" | "rendah" | "sedang" | "tinggi";
/** Fixed in one place, or appearing wherever the thumb lands. */
export type StickMode = "tetap" | "ikut";
export type TouchMode = "auto" | "selalu" | "sembunyi";

export interface Settings {
  track: TrackId;
  music: number;
  effects: number;
  showNotices: boolean;
  showRanking: boolean;
  camera: number;
  quality: Quality;
  layout: Layout;
  stickMode: StickMode;
  stickSense: number;
  touch: TouchMode;
}

const DEFAULTS: Settings = {
  track: "petualangan",
  music: 55,
  effects: 75,
  showNotices: true,
  showRanking: true,
  camera: 50,
  quality: "auto",
  layout: DEFAULT_LAYOUT,
  stickMode: "tetap",
  stickSense: 50,
  touch: "auto",
};

let current: Settings | null = null;
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  if (!current) {
    const saved = { ...DEFAULTS, ...readJson<Partial<Settings>>("pengaturan") };
    // A file from the player's device cannot be restored after a reload.
    current = { ...saved, track: saved.track === "sendiri" ? DEFAULTS.track : saved.track, layout: cleanLayout(saved.layout) };
  }
  return current;
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...getSettings(), ...patch };
  writeItem("pengaturan", JSON.stringify(current));
  listeners.forEach((listener) => listener());
}

export function subscribeSettings(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useSettings = () => useSyncExternalStore(subscribeSettings, getSettings, () => DEFAULTS);
