import type { AvatarConfig } from "./types";

export const SKINS = [
  { name: "Kuning langsat", hex: "#f7d0a6" },
  { name: "Sawo muda", hex: "#e2a876" },
  { name: "Sawo matang", hex: "#c48552" },
  { name: "Cokelat", hex: "#955c35" },
  { name: "Cokelat tua", hex: "#653f27" },
];

export const SHIRTS = [
  { name: "Putih seragam", hex: "#fafaf5" },
  { name: "Merah", hex: "#e13b2b" },
  { name: "Biru", hex: "#0f73d4" },
  { name: "Kuning", hex: "#ffc81f" },
  { name: "Hijau", hex: "#23a455" },
  { name: "Oranye", hex: "#f07f13" },
  { name: "Ungu", hex: "#7b4fd0" },
  { name: "Hitam", hex: "#262b36" },
];

export const PANTS = [
  { name: "Merah SD", hex: "#c2261c" },
  { name: "Biru SMP", hex: "#1f3f91" },
  { name: "Abu-abu", hex: "#78838f" },
  { name: "Cokelat pramuka", hex: "#6a4628" },
  { name: "Hijau", hex: "#1c7a43" },
  { name: "Hitam", hex: "#20242e" },
];

export const HEADS = [
  "Rambut pendek",
  "Rambut panjang",
  "Kerudung",
  "Topi SD",
  "Peci",
  "Caping",
  "Topi koki",
  "Mahkota",
];

export const FACES = ["Senyum", "Semangat", "Kacamata", "Kedip"];

export const DEFAULT_AVATAR: AvatarConfig = { skin: 1, shirt: 0, pants: 0, head: 3, face: 0 };

const LIMITS: Record<keyof AvatarConfig, number> = {
  skin: SKINS.length,
  shirt: SHIRTS.length,
  pants: PANTS.length,
  head: HEADS.length,
  face: FACES.length,
};

/** Keeps every index inside its palette, whatever the client or storage sent. */
export function cleanAvatar(value: unknown): AvatarConfig {
  const source = (value ?? {}) as Partial<Record<keyof AvatarConfig, unknown>>;
  const result = { ...DEFAULT_AVATAR };
  for (const key of Object.keys(LIMITS) as (keyof AvatarConfig)[]) {
    const n = Number(source[key]);
    if (Number.isInteger(n) && n >= 0 && n < LIMITS[key]) result[key] = n;
  }
  return result;
}

/** Preset phrases only, so classrooms do not need a chat moderator. */
export const PHRASES = ["Halo!", "Ayo ke sini!", "Semangat!", "Keren!", "Tunggu aku!", "Terima kasih!"];
