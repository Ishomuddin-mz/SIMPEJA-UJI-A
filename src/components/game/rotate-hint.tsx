"use client";

import { RotateCcwSquare } from "lucide-react";
import { useState } from "react";
import { enterFullscreen, useCanFullscreen } from "@/lib/screen";

/** Only visible on a phone held upright; tilting it makes this disappear by itself. */
export function RotateHint() {
  const [dismissed, setDismissed] = useState(false);
  const canFull = useCanFullscreen();
  if (dismissed) return null;
  return (
    <div className="absolute inset-0 z-20 hidden place-items-center bg-ink/85 p-6 text-center text-white touch:portrait:grid">
      <div className="max-w-xs">
        <RotateCcwSquare className="mx-auto size-20 text-sun" strokeWidth={1.75} aria-hidden />
        <h2 className="mt-4 text-3xl">Putar HP kamu ke samping</h2>
        <p className="mt-2 text-lg">Layar mendatar memberi ruang lebih luas untuk joystick dan soal.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {canFull && (
            <button type="button" className="brick brick-sun" onClick={() => void enterFullscreen()}>
              Layar Penuh
            </button>
          )}
          <button type="button" className="brick brick-mist" onClick={() => setDismissed(true)}>
            Tetap Tegak
          </button>
        </div>
      </div>
    </div>
  );
}
