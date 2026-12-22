import { Check, X } from "lucide-react";
import type { ReactNode } from "react";
import { FractionText } from "@/components/fraction-text";
import { PAD_COLORS } from "@/lib/levels";
import { optionLetter } from "@/lib/text";
import type { AnswerRecord, PublicQuestion } from "@/lib/types";

/** Letter badge in the colour of its floor pad, followed by the answer text. */
export function OptionLabel({ index, children, note }: { index: number; children: string; note?: string }) {
  return (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg font-display text-xl text-white" style={{ background: PAD_COLORS[index] }}>
        {optionLetter(index)}
      </span>
      <span className="grow">
        <FractionText>{children}</FractionText>
        {note && <span className="block text-sm font-normal">{note}</span>}
      </span>
    </>
  );
}

const TILE = "flex min-h-12 items-center gap-2.5 rounded-[10px] border-2 p-1.5 pr-3 leading-tight font-bold";

/** The right answer, next to the pupil's own choice when that was a different one. */
export function AnswerTiles({ question, answer }: { question: PublicQuestion; answer: AnswerRecord }) {
  const { choice, correct, correctIndex } = answer;
  const shown = correct ? [correctIndex] : [choice, correctIndex].sort((a, b) => a - b);
  return (
    <ul className={`grid gap-2 ${correct ? "" : "grid-cols-2 max-sm:portrait:grid-cols-1"}`}>
      {shown.map((i) =>
        i === correctIndex ? (
          <li key={i} className={`${TILE} border-leaf bg-leaf text-white`}>
            <OptionLabel index={i} note={correct ? undefined : "Kunci jawaban"}>
              {question.options[i]}
            </OptionLabel>
            <Check className="size-6 shrink-0" strokeWidth={4} aria-label="Jawaban benar" />
          </li>
        ) : (
          <li key={i} className={`${TILE} border-tomato bg-(--tile)`}>
            <OptionLabel index={i} note="Jawabanmu">
              {question.options[i]}
            </OptionLabel>
            <X className="size-6 shrink-0 text-tomato" strokeWidth={4} aria-label="Belum tepat" />
          </li>
        ),
      )}
    </ul>
  );
}

export function Explanation({ heading, children }: { heading: ReactNode; children: string }) {
  return (
    <div className="mt-2 rounded-xl bg-(--tile) px-4 py-3 short:px-3 short:py-2">
      {heading}
      {children && (
        <p className="mt-1 leading-relaxed short:mt-0 short:leading-snug">
          <FractionText>{children}</FractionText>
        </p>
      )}
    </div>
  );
}

/** On a phone held sideways it sits in front of the explanation, which saves a line. */
export function Verdict({ correct }: { correct: boolean }) {
  return (
    <p className={`inline-block rounded-lg px-2.5 py-1 font-display text-xl leading-none text-white short:float-left short:mr-2.5 short:py-0.5 short:text-base short:leading-none ${correct ? "bg-leaf" : "bg-tomato"}`}>
      {correct ? "Benar!" : "Belum tepat"}
    </p>
  );
}
