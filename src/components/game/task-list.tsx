"use client";

import { Check, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { Modal } from "@/components/modal";
import { useGame } from "@/game/store";
import { assignLevels, LEVELS } from "@/lib/levels";
import { formatTime } from "@/lib/text";

/** Answering time so far: finished questions plus the one that is open right now. */
export function useWorkTime(): { total: number; current: number; running: boolean } {
  const done = useGame((s) => s.workMs);
  const openAt = useGame((s) => s.openAt);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (openAt === null) return;
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, [openAt]);
  const current = openAt === null ? 0 : Math.max(0, now - openAt);
  return { total: done + current, current, running: openAt !== null };
}

function useTasks() {
  const questions = useGame((s) => s.session?.questions);
  const answers = useGame((s) => s.answers);
  const open = useGame((s) => s.openQuestion);
  const list = questions ?? [];
  const levels = assignLevels(list.length);
  const next = open ?? list.findIndex((question) => !answers[question.id]);
  return list.map((question, i) => ({ number: i + 1, level: levels[i], answer: answers[question.id], next: i === next }));
}

/** Small numbered tiles in the corner: a tick means done. */
export function TaskTiles() {
  const level = useGame((s) => s.level);
  const tasks = useTasks();
  // Long question sets only show the current level, so the row stays short.
  const shown = tasks.length > 12 ? tasks.filter((task) => task.level === level) : tasks;
  return (
    <span role="list" className="flex gap-1">
      {shown.map(({ number, answer, next }) => (
        <span
          key={number}
          role="listitem"
          className={`grid h-5 min-w-5 place-items-center rounded-[5px] px-0.5 font-display text-xs leading-none ${answer ? "bg-[#23a455]" : next ? "bg-sun text-ink" : "bg-white/20"}`}
        >
          {answer ? <Check className="size-3.5" strokeWidth={5} aria-hidden /> : number}
          {answer && <span className="sr-only">Soal {number} selesai</span>}
        </span>
      ))}
    </span>
  );
}

export function TaskDialog({ onClose }: { onClose: () => void }) {
  const level = useGame((s) => s.level);
  const { total } = useWorkTime();
  const tasks = useTasks();
  const done = tasks.filter((task) => task.answer).length;
  const levels = [...new Set(tasks.map((task) => task.level))];
  return (
    <Modal title="Daftar soal" onClose={onClose}>
      <p className="flex flex-wrap gap-x-6 gap-y-1 text-lg">
        <span>
          <b>{done}</b> dari {tasks.length} selesai
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Timer className="size-5" strokeWidth={2.5} aria-hidden />
          <b className="tabular-nums">{formatTime(total)}</b> mengerjakan soal
        </span>
      </p>
      {levels.map((current) => (
        <section key={current} className="mt-5">
          <h3 className="text-lg">
            Level {current}: {LEVELS[current - 1].name}
          </h3>
          <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
            {tasks
              .filter((task) => task.level === current)
              .map(({ number, answer, next }) => (
                <li key={number} className={`flex min-h-12 items-center gap-3 rounded-[10px] border-2 px-3 ${answer ? "border-leaf bg-leaf/8" : next ? "border-sun-deep bg-sun/20" : "border-line"}`}>
                  <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${answer ? "bg-leaf text-white" : "border-2 border-line"}`}>
                    {answer && <Check className="size-5" strokeWidth={4} aria-hidden />}
                  </span>
                  <span className="font-bold">Soal {number}</span>
                  <span className="ml-auto text-right text-sm text-ink-soft tabular-nums">
                    {answer ? `Selesai, ${formatTime(answer.elapsedMs)}` : next ? "Kerjakan sekarang" : current > level ? "Terkunci" : "Belum"}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </Modal>
  );
}
