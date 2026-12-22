import { useSyncExternalStore } from "react";
import { DEFAULT_AVATAR } from "./avatar";
import { readProfile, saveProfile, type Profile } from "./storage";

const SERVER: Profile = { name: "", avatar: DEFAULT_AVATAR };
let current: Profile | null = null;
const listeners = new Set<() => void>();

export function getProfile(): Profile {
  return (current ??= readProfile());
}

export function updateProfile(patch: Partial<Profile>) {
  current = { ...getProfile(), ...patch };
  saveProfile(current);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useProfile = () => useSyncExternalStore(subscribe, getProfile, () => SERVER);
