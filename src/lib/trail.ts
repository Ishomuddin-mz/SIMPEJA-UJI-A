/*
 * Movement travels as a short trail instead of a single position. Each sample is
 * age in ms, x, y, z, heading, animation; oldest first. Characters keep moving
 * smoothly even when a phone reports only once a second, which is what lets a
 * room grow without a limit.
 */
export const SAMPLE = 6;
export const MAX_SAMPLES = 20;

/** Others drawn as characters. Everyone further away is a dot on the map. */
export const NEARBY = 32;

export const SLOWEST = 6000;

/**
 * Milliseconds between two updates of one player. A class makes about 50
 * requests a second together, and a whole school never more than about 300.
 */
export function paceFor(players: number): number {
  const pleasant = Math.min(1500, Math.max(150, players * 20));
  return Math.min(SLOWEST, Math.max(pleasant, players * 3.4));
}

/** Milliseconds between two samples, so that a trail always covers the time since the last update. */
export const samplingFor = (players: number) => Math.max(140, paceFor(players) / (MAX_SAMPLES - 3));
