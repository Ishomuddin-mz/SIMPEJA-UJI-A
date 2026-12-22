"use client";

import { BookOpenCheck, Navigation2, Timer, WifiOff, Zap } from "lucide-react";
import { ScorePie } from "@/components/score-pie";
import type { Engine } from "@/game/engine";
import { useSettings } from "@/game/settings";
import { correctCount, game, useGame, type Toast } from "@/game/store";
import { LEVELS } from "@/lib/levels";
import { useWide } from "@/lib/screen";
import { formatTime, grade } from "@/lib/text";
import { ControlLayer, ScreenArea } from "./control-layer";
import type { DialogName } from "./game-app";
import { QuestionCard } from "./question-card";
import { LiveRanking } from "./ranking-list";
import { TaskTiles, useWorkTime } from "./task-list";

interface Props {
  engine: Engine;
  greeting: boolean;
  setGreeting: (open: boolean) => void;
  onDialog: (name: DialogName) => void;
}

export function Hud({ engine, greeting, setGreeting, onDialog }: Props) {
  const { showNotices, showRanking } = useSettings();
  const wide = useWide();
  const panelOpen = useGame((s) => s.panelOpen);
  const online = useGame((s) => s.online);
  const boosted = useGame((s) => s.boosted);
  const finished = useGame((s) => s.finished);

  return (
    <ScreenArea className="pointer-events-none">
      {/* Held upright, the buttons need the first row, so the score moves below them. */}
      <div className={`absolute top-0 left-0 flex flex-col items-start gap-1.5 ${panelOpen ? "max-xl:landscape:hidden" : "max-sm:portrait:top-13"}`}>
        <ScoreCard onOpen={() => onDialog("tasks")} />
        <div className={`flex flex-col items-start gap-1.5 ${panelOpen ? "max-lg:hidden" : ""}`}>
          {!wide && <Goal />}
          {finished && !panelOpen && (
            <button type="button" className="brick brick-sun pointer-events-auto" onClick={() => game.set({ showResults: true })}>
              <BookOpenCheck className="size-5" strokeWidth={2.5} aria-hidden />
              Hasil dan Pembahasan
            </button>
          )}
          {boosted && (
            <p className="flex items-center gap-1.5 rounded-xl bg-sun px-3 py-1.5 font-display text-ink">
              <Zap className="size-4 fill-ink" aria-hidden /> Lari cepat
            </p>
          )}
          {!online && (
            <p role="status" className="flex items-center gap-2 rounded-xl bg-tomato px-3 py-1.5 font-bold text-white">
              <WifiOff className="size-4" strokeWidth={3} aria-hidden /> Koneksi terputus. Menghubungkan lagi…
            </p>
          )}
          {showNotices && <Notices />}
        </div>
      </div>

      {wide && !panelOpen && (
        <div className="absolute top-0 left-1/2 -translate-x-1/2">
          <Goal />
        </div>
      )}
      {wide && showRanking && (
        <div className="absolute top-62 right-0">
          <LiveRanking />
        </div>
      )}

      <Intro />
      <KeyHints />
      <ControlLayer engine={engine} greeting={greeting} setGreeting={setGreeting} onDialog={onDialog} />
      <QuestionCard engine={engine} />
    </ScreenArea>
  );
}

/** Score, answering time and ticks; opens the full question list. */
function ScoreCard({ onOpen }: { onOpen: () => void }) {
  const total = useGame((s) => s.session?.questions.length ?? 0);
  const correct = useGame(correctCount);
  const level = useGame((s) => s.level);
  return (
    <button type="button" onClick={onOpen} title="Daftar soal" className="hud pointer-events-auto flex items-center gap-2.5 py-1.5 pr-3 pl-1.5 text-left">
      <ScorePie correct={correct} total={total} className="size-15 shrink-0 short:size-13" />
      <span className="block leading-tight">
        <span className="block font-display text-lg short:text-base">
          Level {level}: {LEVELS[level - 1].name}
        </span>
        <span className="mt-0.5 mb-1 flex items-center gap-3 font-bold tabular-nums">
          <span className="text-sun">Nilai {grade(correct, total)}</span>
          <Clock />
        </span>
        <span className="block max-sm:portrait:hidden">
          <TaskTiles />
        </span>
      </span>
    </button>
  );
}

function Clock() {
  const { total, running } = useWorkTime();
  return (
    <span className={`flex items-center gap-1 ${running ? "" : "text-white/70"}`}>
      <Timer className={`size-4 ${running ? "text-sun" : ""}`} strokeWidth={3} aria-hidden />
      <span className="sr-only">Waktu mengerjakan soal</span>
      {formatTime(total)}
      {!running && <span className="text-xs font-normal">jeda</span>}
    </span>
  );
}

function Goal() {
  const goal = useGame((s) => s.goal);
  if (!goal) return null;
  return (
    <p className="hud flex items-center gap-2 px-3 py-2 font-display text-lg leading-none short:py-1.5 short:text-base">
      <Navigation2 className="size-5 fill-sun text-sun" style={{ rotate: `${goal.turn}rad` }} aria-hidden />
      {goal.text}
      <span className="font-sans text-base font-bold text-white/80 tabular-nums">{goal.distance} m</span>
    </p>
  );
}

const TONES: Record<Toast["tone"], string> = {
  info: "hud",
  good: "bg-leaf text-white",
  level: "bg-sun text-ink",
};

function Notices() {
  const toasts = useGame((s) => s.toasts);
  return (
    <ul aria-live="polite" className="flex w-[min(18rem,40vw)] flex-col items-start gap-1.5 max-sm:w-[62vw]">
      {toasts.map((toast) => (
        <li key={toast.id} className={`animate-drop rounded-xl px-3 py-1.5 leading-snug font-bold short:text-sm ${TONES[toast.tone]}`}>
          {toast.text}
        </li>
      ))}
    </ul>
  );
}

function Intro() {
  const show = useGame((s) => s.intro);
  const total = useGame((s) => s.session?.questions.length ?? 0);
  if (!show) return null;
  return (
    <div role="status" className="absolute inset-x-0 top-[30%] grid justify-items-center gap-3 px-4 text-center">
      <p className="animate-pop font-display text-5xl text-white [paint-order:stroke] [-webkit-text-stroke:10px_var(--color-ink)] short:text-4xl">Temukan {total} kotak misteri!</p>
      <p className="hud px-4 py-2 text-lg font-bold short:text-base">Ikuti panah kuning di kakimu. Waktu baru berjalan saat kotak dibuka.</p>
    </div>
  );
}

const HINTS = [
  ["WASD / panah", "jalan"],
  ["Spasi", "lompat"],
  ["Geser mouse", "putar kamera"],
];

function KeyHints() {
  return (
    <ul className="hud animate-hint absolute bottom-0 left-1/2 flex -translate-x-1/2 gap-5 px-4 py-2 whitespace-nowrap max-md:hidden touch:hidden">
      {HINTS.map(([key, does]) => (
        <li key={key}>
          <kbd className="mr-1.5 rounded-md bg-white px-1.5 py-0.5 font-display text-ink">{key}</kbd>
          {does}
        </li>
      ))}
    </ul>
  );
}
