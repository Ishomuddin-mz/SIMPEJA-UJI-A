import { cleanAvatar, DEFAULT_AVATAR, SKINS } from "./avatar";
import type { AvatarConfig } from "./types";

/*
 * Everything a browser remembers about its player. Storage can be blocked
 * (private mode, school policies), so every access is guarded.
 */

export function readItem(key: string): string | null {
  try {
    return localStorage.getItem(`simpeca:${key}`);
  } catch {
    return null;
  }
}

export function writeItem(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(`simpeca:${key}`);
    else localStorage.setItem(`simpeca:${key}`, value);
  } catch {
    // The game still works, it just forgets on reload.
  }
}

export function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(readItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** crypto.randomUUID is missing on plain http, which is common on school networks. */
function uuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const memory = new Map<string, string>();

function keptId(key: string): string {
  const known = memory.get(key) ?? readItem(key);
  const id = known && /^[0-9a-f-]{36}$/.test(known) ? known : uuid();
  memory.set(key, id);
  writeItem(key, id);
  return id;
}

export const deviceId = () => keptId("perangkat");
/** Proves that this browser made a question set, so only it can edit the set. */
export const ownerKey = () => keptId("kunci-guru");

export interface Profile {
  name: string;
  avatar: AvatarConfig;
}

export function readProfile(): Profile {
  const saved = readJson<AvatarConfig>("karakter");
  const fresh = { ...DEFAULT_AVATAR, skin: Math.floor(Math.random() * SKINS.length), head: Math.floor(Math.random() * 4) };
  return { name: readItem("nama") ?? "", avatar: saved ? cleanAvatar(saved) : fresh };
}

export function saveProfile({ name, avatar }: Profile) {
  writeItem("nama", name);
  writeItem("karakter", JSON.stringify(avatar));
}

export interface SavedSession {
  playerId: string;
  token: string;
}

export const readSession = (code: string) => readJson<SavedSession>(`sesi:${code}`);
export const saveSession = (code: string, session: SavedSession | null) =>
  writeItem(`sesi:${code}`, session && JSON.stringify(session));
