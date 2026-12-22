"use client";

import { Timer } from "lucide-react";
import { FractionText } from "@/components/fraction-text";
import { QuestionFigure } from "@/components/question-figure";
import type { Engine } from "@/game/engine";
import { useGame } from "@/game/store";
import { assignLevels, cardColors } from "@/lib/levels";
import { formatTime } from "@/lib/text";
import { AnswerTiles, Explanation, OptionLabel, Verdict } from "./answer-review";
import { useWorkTime } from "./task-list";

/**
 * Appears once the mystery box is open. Docked above the character on large
 * screens so the answer pads stay visible; on phones it takes the full screen.
 */
export function QuestionCard({ engine }: { engine: Engine }) {
  const session = useGame((s) => s.session);
  const index = useGame((s) => s.question);
  const open = useGame((s) => s.panelOpen);
  const selected = useGame((s) => s.selected);
  const sending = useGame((s) => s.sending);
  const sendError = useGame((s) => s.sendError);
  const feedback = useGame((s) => s.feedback);
  const finished = useGame((s) => s.finished);
  if (!session || index === null || !open) return null;
  const question = session.questions[index];
  const level = assignLevels(session.questions.length)[index];
  // One long answer is enough to give all of them a full row on an upright phone.
  const longOptions = question.options.some((option) => option.length > 20);

  return (
    <section
      key={index}
      aria-label={`Soal ${index + 1}`}
      className="plate level-card animate-drop pointer-events-auto absolute top-0 left-1/2 z-10 flex max-h-full w-[min(36rem,100%)] -translate-x-1/2 flex-col max-lg:portrait:top-22 max-lg:portrait:max-h-[calc(100%-5.5rem)] lg:max-h-[64dvh] short:top-1/2 short:max-h-full short:w-[min(46rem,100%)] short:-translate-y-1/2"
      style={cardColors(level)}
    >
      <header className="flex min-h-14 items-center gap-2 px-5 pt-2 short:min-h-13 short:pr-52 short:pl-4">
        <h2 className="text-2xl short:text-xl">Soal {index + 1}</h2>
        <p className="text-ink/80">dari {session.questions.length}</p>
        <QuestionClock elapsedMs={feedback?.elapsedMs} />
      </header>

      <div className="min-h-0 grow overflow-y-auto overscroll-contain px-5 pb-1 short:px-4 short:pb-4">
        <div className="flex items-center gap-4">
          <p className="grow text-lg leading-relaxed lg:text-xl lg:leading-relaxed short:text-lg short:leading-snug">
            <FractionText>{question.text}</FractionText>
          </p>
          <QuestionFigure visual={question.visual} image={question.image} className="size-32 shrink-0 max-sm:size-24 short:size-20" />
        </div>

        <div className="mt-3 short:mt-2">
          {feedback ? (
            <div role="status">
              <AnswerTiles question={question} answer={feedback} />
              <Explanation heading={<Verdict correct={feedback.correct} />}>{feedback.explanation}</Explanation>
            </div>
          ) : (
            <ul className={`grid grid-cols-2 gap-2 ${longOptions ? "max-sm:portrait:grid-cols-1" : ""}`}>
              {question.options.map((option, i) => (
                <li key={i}>
                  <button
                    type="button"
                    aria-pressed={selected === i}
                    disabled={sending}
                    onClick={() => engine.select(i)}
                    className="flex min-h-12 w-full items-center gap-2.5 rounded-[10px] border-2 border-(--edge) bg-(--tile) p-1.5 pr-3 text-left leading-tight font-bold hover:border-ink-soft aria-pressed:border-sea aria-pressed:bg-white aria-pressed:ring-3 aria-pressed:ring-sea"
                  >
                    <OptionLabel index={i}>{option}</OptionLabel>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {sendError && (
          <p role="alert" className="mt-3 rounded-xl bg-(--tile) px-4 py-2 font-bold text-tomato">
            {sendError}
          </p>
        )}
      </div>

      {/* On a phone held sideways the button moves up beside the title to save height. */}
      <footer className="flex items-center gap-3 px-5 pt-3 pb-5 short:absolute short:top-2 short:right-3 short:p-0">
        {feedback ? (
          <button type="button" className="brick brick-sea ml-auto text-xl" onClick={() => engine.proceed()}>
            {finished ? "Lihat Hasil" : "Lanjut"} <Key>E</Key>
          </button>
        ) : (
          <>
            <p className="grow text-sm leading-snug text-ink/80 short:hidden">
              <span className="touch:hidden">Injak ubin huruf di lantai atau klik jawabannya.</span>
              <span className="hidden touch:inline">Ketuk jawabannya, lalu kunci.</span>
            </p>
            <button type="button" className="brick brick-sea shrink-0 text-xl" disabled={selected === null || sending} onClick={() => void engine.submit()}>
              {sending ? "Mengirim…" : "Kunci Jawaban"} <Key>E</Key>
            </button>
          </>
        )}
      </footer>
    </section>
  );
}

/** Time spent on this one question; it stops when the answer is locked. */
function QuestionClock({ elapsedMs }: { elapsedMs?: number }) {
  const { current } = useWorkTime();
  return (
    <p className="ml-auto flex items-center gap-1.5 rounded-lg bg-(--tile) px-2.5 py-1 font-bold tabular-nums">
      <Timer className="size-4 text-sea" strokeWidth={3} aria-hidden />
      <span className="sr-only">Waktu soal ini</span>
      {formatTime(elapsedMs ?? current)}
    </p>
  );
}

function Key({ children }: { children: string }) {
  return (
    <kbd aria-hidden className="grid size-6 place-items-center rounded-md bg-ink/85 font-display text-sm text-white touch:hidden">
      {children}
    </kbd>
  );
}
