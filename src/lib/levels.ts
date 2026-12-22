import type { CSSProperties } from "react";

/**
 * `card` is the background of a level's questions and explanations, `edge` its
 * darker rim. All five cards are equally light, so dark text reads well on each.
 */
export const LEVELS = [
  { name: "Kampung Pizza", color: "#f0a51b", card: "#fedb6d", edge: "#dba62a" },
  { name: "Kebun Jeruk", color: "#2f9e4f", card: "#b9e991", edge: "#7fb44e" },
  { name: "Lembah Cokelat", color: "#83502f", card: "#8fdff8", edge: "#3faac8" },
  { name: "Bukit Pita", color: "#e2649a", card: "#fdb1ce", edge: "#d9789f" },
  { name: "Gunung Berapi", color: "#dd4a1d", card: "#ffb75e", edge: "#dc8428" },
] as const;

/** CSS variables that give a .level-card the colours of its level. */
export function cardColors(level: number): CSSProperties {
  const { card, edge } = LEVELS[level - 1];
  return { "--card": card, "--edge": edge } as CSSProperties;
}

/** Answer colours avoid red and green, which are reserved for wrong and right. */
export const PAD_COLORS = ["#0f73d4", "#f07f13", "#7b4fd0", "#0d9488", "#d63d86"];

/**
 * Spreads questions over at most five levels and returns the 1-based level of
 * each one. When they do not divide evenly the harder levels take the extras.
 */
export function assignLevels(total: number): number[] {
  const count = Math.min(LEVELS.length, total);
  const result: number[] = [];
  for (let level = 0; level < count; level++) {
    const size = Math.floor(total / count) + (level >= count - (total % count) ? 1 : 0);
    for (let i = 0; i < size; i++) result.push(level + 1);
  }
  return result;
}
