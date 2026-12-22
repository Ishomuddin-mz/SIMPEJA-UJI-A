import { useCallback, useSyncExternalStore } from "react";

type Lockable = ScreenOrientation & { lock?: (orientation: "landscape") => Promise<void> };

/** Fills the screen and turns it sideways. Browsers only allow this right after a tap or key press. */
export async function enterFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as Lockable).lock?.("landscape");
  } catch {
    // iPhones and desktops may refuse one or both; the game still fits the window.
  }
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void enterFullscreen();
}

function onFullscreenChange(listener: () => void) {
  document.addEventListener("fullscreenchange", listener);
  return () => document.removeEventListener("fullscreenchange", listener);
}

export const useFullscreen = () =>
  useSyncExternalStore(
    onFullscreenChange,
    () => document.fullscreenElement !== null,
    () => false,
  );

const never = () => () => undefined;

export const useCanFullscreen = () =>
  useSyncExternalStore(
    never,
    () => document.fullscreenEnabled === true,
    () => false,
  );

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Tablets and desktops, where the map and ranking may be larger. */
export const useWide = () => useMedia("(min-width: 1024px) and (min-height: 600px)");

/** Keeps the phone from dimming while a pupil is reading. Returns a function that lets it sleep again. */
export function keepAwake(): () => void {
  if (!("wakeLock" in navigator)) return () => undefined;
  let lock: WakeLockSentinel | null = null;
  let done = false;
  const hold = async () => {
    if (document.hidden || done) return;
    try {
      lock = await navigator.wakeLock.request("screen");
      if (done) void lock.release();
    } catch {
      // Low battery mode may refuse; nothing else depends on it.
    }
  };
  void hold();
  document.addEventListener("visibilitychange", hold);
  return () => {
    done = true;
    document.removeEventListener("visibilitychange", hold);
    void lock?.release();
  };
}
