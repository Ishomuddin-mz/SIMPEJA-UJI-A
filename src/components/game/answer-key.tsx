"use client";

import { Check, Timer, X } from "lucide-react";
import { FractionText } from "@/components/fraction-text";
import { QuestionFigure } from "@/components/question-figure";
import { useGame } from "@/game/store";
import { assignLevels, cardColors } from "@/lib/levels";
import { formatTime } from "@/lib/text";
import { AnswerTiles, Explanation } from "./answer-review";

const anchor = (number: number) => `kunci-${number}`;

/** Every question with its key and explanation; mistakes can be reached with one tap. */
export function AnswerKey() {
  const questions = useGame((s) => s.session?.questions);
  const answers = useGame((s) => s.answers);
  if (!questions) return null;
  const levels = assignLevels(questions.length);
  const done = questions.flatMap((question, i) => {
    const answer = answers[question.id];
    return answer ? [{ question, answer, number: i + 1, level: levels[i] }] : [];
  });
  const mistakes = done.filter(({ answer }) => !answer.correct);

  return (
    <>
      {mistakes.length === 0 ? (
        <p className="text-lg font-bold">Semua jawabanmu benar. Hebat!</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-lg font-bold">Belum tepat:</p>
          {mistakes.map(({ number }) => (
            <button
              key={number}
              type="button"
              className="min-h-10 rounded-[10px] border-2 border-tomato px-3 font-display text-lg text-tomato hover:bg-tomato hover:text-white"
              onClick={() => document.getElementById(anchor(number))?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              Soal {number}
            </button>
          ))}
        </div>
      )}
      <ol className="mt-4 grid gap-4">
        {done.map(({ question, answer, number, level }) => (
          <li key={question.id} id={anchor(number)} className="plate level-card scroll-mt-2 p-4 pb-6" style={cardColors(level)}>
            <div className="flex items-center gap-2.5">
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg text-white ${answer.correct ? "bg-leaf" : "bg-tomato"}`}>
                {answer.correct ? <Check className="size-5" strokeWidth={4} aria-label="Benar" /> : <X className="size-5" strokeWidth={4} aria-label="Belum tepat" />}
              </span>
              <h3 className="text-xl">Soal {number}</h3>
              <p className="ml-auto flex items-center gap-1.5 rounded-lg bg-(--tile) px-2.5 py-1 font-bold tabular-nums">
                <Timer className="size-4 text-sea" strokeWidth={3} aria-hidden />
                <span className="sr-only">Waktu soal ini</span>
                {formatTime(answer.elapsedMs)}
              </p>
            </div>
            <div className="mt-2 mb-3 flex items-center gap-4">
              <p className="grow text-lg leading-relaxed short:leading-snug">
                <FractionText>{question.text}</FractionText>
              </p>
              <QuestionFigure visual={question.visual} image={question.image} className="size-24 shrink-0" />
            </div>
            <AnswerTiles question={question} answer={answer} />
            {answer.explanation && <Explanation heading={<h4 className="font-display text-lg">Pembahasan</h4>}>{answer.explanation}</Explanation>}
          </li>
        ))}
      </ol>
    </>
  );
}
