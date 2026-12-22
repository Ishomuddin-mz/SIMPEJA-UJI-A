"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Engine } from "@/game/engine";
import { useSettings } from "@/game/settings";
import { game, INITIAL, useGame } from "@/game/store";
import { api } from "@/lib/api";
import { getProfile, useProfile } from "@/lib/profile";
import { enterFullscreen, keepAwake } from "@/lib/screen";
import { deviceId, readSession, saveSession } from "@/lib/storage";
import type { JoinResult, KisiRow, SetSummary } from "@/lib/types";
import { Hud } from "./hud";
import { LayoutEditor } from "./layout-editor";
import { MainMenu } from "./main-menu";
import { ResultsDialog } from "./results-dialog";
import { RankingDialog } from "./ranking-list";
import { RotateHint } from "./rotate-hint";
import { SettingsDialog, type SettingsTab } from "./settings-dialog";
import { InviteDialog } from "./share-panel";
import { TaskDialog } from "./task-list";
import { MapDialog } from "./world-map";

export type DialogName = "settings" | "map" | "ranking" | "tasks" | "invite" | "layout";

interface Props {
  sets: SetSummary[];
  /** Question grid of the built-in set. */
  kisi: { title: string; rows: KisiRow[] };
  initialRoom: string | null;
}

export function GameApp({ sets, kisi, initialRoom }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("tampilan");
  const [greeting, setGreeting] = useState(false);
  const phase = useGame((s) => s.phase);
  const unsupported = useGame((s) => s.unsupported);
  const showResults = useGame((s) => s.showResults);
  const { avatar } = useProfile();
  const { touch } = useSettings();

  // The 3D engine is a separate download, so the menu appears immediately.
  useEffect(() => {
    let current = true;
    let created: Engine | null = null;
    void (async () => {
      try {
        const { Engine } = await import("@/game/engine");
        const made = await Engine.create(canvas.current!, getProfile().avatar);
        if (!current) return made.dispose();
        created = made;
        setEngine(made);
        game.set({ ready: true });
      } catch (error) {
        console.error(error);
        if (current) game.set({ unsupported: true });
      }
    })();
    return () => {
      current = false;
      created?.dispose();
      setEngine(null);
      game.set(INITIAL);
    };
  }, []);

  useEffect(() => engine?.setAvatar(avatar), [engine, avatar]);
  useEffect(() => engine?.setBlocked(dialog !== null || showResults), [engine, dialog, showResults]);
  useEffect(() => {
    engine?.onShortcut((action) => (action === "greet" ? setGreeting((open) => !open) : setDialog(action)));
  }, [engine]);

  // Touch controls follow whatever the player last used, unless the settings decide.
  useEffect(() => {
    const { dataset } = document.documentElement;
    const show = (on: boolean) => {
      if (on) dataset.touch = "";
      else delete dataset.touch;
    };
    const pointer = (event: PointerEvent) => {
      if (touch === "auto" && event.pointerType === "touch") show(true);
      engine?.audio.unlock();
    };
    const key = (event: KeyboardEvent) => {
      if (touch === "auto" && /^(Arrow|Key[WASD]$)/.test(event.code)) show(false);
      engine?.audio.unlock();
    };
    show(touch === "selalu" || (touch === "auto" && window.matchMedia("(pointer: coarse)").matches));
    window.addEventListener("pointerdown", pointer);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", pointer);
      window.removeEventListener("keydown", key);
    };
  }, [engine, touch]);

  useEffect(() => (phase === "playing" ? keepAwake() : undefined), [phase]);

  const play = useCallback(
    async (code: string) => {
      if (!engine) return;
      // Has to happen before any waiting, while the tap still counts as permission.
      if (window.matchMedia("(pointer: coarse)").matches) void enterFullscreen();
      const { name, avatar } = getProfile();
      const room = code.trim().toUpperCase();
      const session = await api<JoinResult>(`/api/rooms/${encodeURIComponent(room)}/join`, {
        body: { name, avatar, device: deviceId(), resume: readSession(room) },
      });
      saveSession(session.room.code, { playerId: session.playerId, token: session.token });
      // Refreshing the page returns to the same room.
      window.history.replaceState(null, "", session.room.isPublic ? "/" : `/?ruang=${session.room.code}`);
      engine.enter(session);
    },
    [engine],
  );

  function leave() {
    setDialog(null);
    engine?.leave();
  }

  if (unsupported) {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <div className="plate max-w-md p-6">
          <h1 className="text-2xl">Grafis 3D belum bisa dibuka</h1>
          <p className="mt-2">
            Peramban ini tidak menyalakan WebGL. Coba perbarui Chrome, Edge, Firefox, atau Safari, lalu nyalakan akselerasi perangkat keras.
          </p>
          <button type="button" className="brick brick-sun mt-4" onClick={() => window.location.reload()}>
            Coba lagi
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#a9dcf6] select-none">
      <div className="absolute inset-0">
        <canvas ref={canvas} className="block size-full touch-none" aria-label="Dunia permainan SIMPECA" />
      </div>
      {phase === "menu" ? (
        <MainMenu ready={engine !== null} sets={sets} kisi={kisi} initialRoom={initialRoom} onPlay={play} onSettings={() => setDialog("settings")} />
      ) : (
        engine && <Hud engine={engine} greeting={greeting} setGreeting={setGreeting} onDialog={setDialog} />
      )}
      {phase === "playing" && <RotateHint />}
      {dialog === "settings" && (
        <SettingsDialog
          engine={engine}
          tab={settingsTab}
          onTab={setSettingsTab}
          onClose={() => setDialog(null)}
          onLayout={() => setDialog("layout")}
          onLeave={phase === "playing" ? leave : null}
        />
      )}
      {dialog === "layout" && <LayoutEditor onClose={() => setDialog("settings")} />}
      {dialog === "tasks" && <TaskDialog onClose={() => setDialog(null)} />}
      {dialog === "invite" && <InviteDialog onClose={() => setDialog(null)} />}
      {dialog === "map" && engine && phase === "playing" && <MapDialog engine={engine} onClose={() => setDialog(null)} />}
      {dialog === "ranking" && <RankingDialog onClose={() => setDialog(null)} />}
      {showResults && engine && <ResultsDialog engine={engine} onReplay={play} onLeave={leave} />}
    </main>
  );
}
