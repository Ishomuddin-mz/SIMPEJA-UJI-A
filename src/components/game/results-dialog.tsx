"use client";

import { ArrowLeft, BookOpenCheck, Trophy } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/modal";
import { ScorePie } from "@/components/score-pie";
import type { Engine } from "@/game/engine";
import { correctCount, useGame } from "@/game/store";
import { formatTime, grade } from "@/lib/text";
import { AnswerKey } from "./answer-key";
import { RankingTable } from "./ranking-list";

interface Props {
  engine: Engine;
  onReplay: (code: string) => Promise<void>;
  onLeave: () => void;
}

type View = "hasil" | "peringkat" | "kunci";

const TITLES: Record<View, string> = {
  hasil: "Semua soal selesai",
  peringkat: "Papan peringkat",
  kunci: "Kunci jawaban",
};

function praise(value: number) {
  if (value === 100) return "Sempurna! Pizzamu utuh kembali.";
  if (value >= 70) return "Hebat! Tinggal sedikit lagi.";
  return "Baca pembahasannya, lalu coba lagi.";
}

export function ResultsDialog({ engine, onReplay, onLeave }: Props) {
  const session = useGame((s) => s.session);
  const correct = useGame(correctCount);
  const finished = useGame((s) => s.finished);
  const workMs = useGame((s) => s.workMs);
  const ranking = useGame((s) => s.ranking);
  const [view, setView] = useState<View>("hasil");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!session || !finished) return null;

  const total = session.questions.length;
  const value = grade(correct, total);
  const place = ranking.rows.find((row) => row.id === session.playerId)?.place;

  async function replay() {
    setBusy(true);
    try {
      await onReplay(session!.room.code);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Coba lagi sebentar.");
      setBusy(false);
    }
  }

  if (view !== "hasil") {
    return (
      <Modal
        // A new key per view, so each one opens scrolled to its top.
        key={view}
        title={TITLES[view]}
        width="44rem"
        onClose={() => engine.closeResults()}
        action={
          <button type="button" className="brick brick-mist" onClick={() => setView("hasil")}>
            <ArrowLeft className="size-5" strokeWidth={3} aria-hidden />
            Kembali
          </button>
        }
      >
        {view === "kunci" ? <AnswerKey /> : <RankingTable />}
      </Modal>
    );
  }

  return (
    <Modal
      key={view}
      title={TITLES[view]}
      width="44rem"
      onClose={() => engine.closeResults()}
      footer={
        <>
          <button type="button" className="brick brick-sun" onClick={() => engine.visitTower()}>
            Ke Menara Juara
          </button>
          <button type="button" className="brick brick-sea" disabled={busy} onClick={() => void replay()}>
            {busy ? "Menyiapkan…" : "Main Lagi"}
          </button>
          <button type="button" className="brick brick-mist" onClick={onLeave}>
            Keluar
          </button>
          {error && (
            <p role="alert" className="w-full font-bold text-tomato">
              {error}
            </p>
          )}
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 short:flex-nowrap">
        <ScorePie correct={correct} total={total} className="size-36 shrink-0 short:size-24" />
        <div className="grow">
          <div className="short:flex short:items-center short:gap-4">
            <p className="font-display text-6xl leading-none short:text-5xl">
              <span className="sr-only">Nilai </span>
              {value}
            </p>
            <p className="mt-1 text-lg font-bold short:mt-0">{praise(value)}</p>
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 short:mt-1">
            <Stat label="Benar" value={`${correct} dari ${total}`} />
            <Stat label="Waktu mengerjakan" value={formatTime(workMs)} />
            {place && <Stat label="Peringkat" value={`${place} dari ${ranking.total}`} />}
          </dl>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2.5 max-sm:portrait:grid-cols-1 short:mt-2.5">
        <button type="button" className="brick brick-sun min-h-16 text-xl short:min-h-12 short:px-2 short:text-base" onClick={() => setView("peringkat")}>
          <Trophy className="size-7 shrink-0 short:size-6" strokeWidth={2.5} aria-hidden />
          Papan Peringkat
        </button>
        <button type="button" className="brick brick-leaf min-h-16 text-xl short:min-h-12 short:px-2 short:text-base" onClick={() => setView("kunci")}>
          <BookOpenCheck className="size-7 shrink-0 short:size-6" strokeWidth={2.5} aria-hidden />
          Kunci Jawaban dan Pembahasan
        </button>
      </div>
    </Modal>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="font-display text-xl tabular-nums">{value}</dd>
    </div>
  );
}
