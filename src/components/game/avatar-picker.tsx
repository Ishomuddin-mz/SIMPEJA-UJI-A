"use client";

import { Check } from "lucide-react";
import { FACES, HEADS, PANTS, SHIRTS, SKINS } from "@/lib/avatar";
import { updateProfile, useProfile } from "@/lib/profile";
import type { AvatarConfig } from "@/lib/types";

const COLORS: { key: "skin" | "shirt" | "pants"; label: string; list: { name: string; hex: string }[] }[] = [
  { key: "skin", label: "Kulit", list: SKINS },
  { key: "shirt", label: "Baju", list: SHIRTS },
  { key: "pants", label: "Celana", list: PANTS },
];
const SHAPES: { key: "head" | "face"; label: string; list: string[] }[] = [
  { key: "head", label: "Kepala", list: HEADS },
  { key: "face", label: "Wajah", list: FACES },
];

/** The 3D character next to the menu changes along with every choice. */
export function AvatarPicker() {
  const { avatar } = useProfile();
  const pick = (patch: Partial<AvatarConfig>) => updateProfile({ avatar: { ...avatar, ...patch } });

  return (
    <div className="grid gap-4">
      {COLORS.map(({ key, label, list }) => (
        <fieldset key={key}>
          <legend className="font-display text-lg">{label}</legend>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {list.map(({ name, hex }, i) => (
              <button
                key={name}
                type="button"
                aria-label={name}
                title={name}
                aria-pressed={avatar[key] === i}
                onClick={() => pick({ [key]: i })}
                className="grid size-11 place-items-center rounded-[10px] border-3 border-line aria-pressed:border-sea"
                style={{ background: hex }}
              >
                {avatar[key] === i && (
                  <span className="grid size-6 place-items-center rounded-md bg-white text-ink">
                    <Check className="size-4" strokeWidth={4} aria-hidden />
                  </span>
                )}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      {SHAPES.map(({ key, label, list }) => (
        <fieldset key={key}>
          <legend className="font-display text-lg">{label}</legend>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {list.map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={avatar[key] === i}
                onClick={() => pick({ [key]: i })}
                className="min-h-11 rounded-[10px] border-2 border-line px-3 font-bold aria-pressed:border-sea aria-pressed:bg-sea aria-pressed:text-white"
              >
                {name}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
