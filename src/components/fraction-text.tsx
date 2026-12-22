import { splitFractions } from "@/lib/text";

const PUNCTUATION = /^[,.;:!?]+/;

/** Text in which every "1/8" is drawn as a stacked fraction. */
export function FractionText({ children }: { children: string }) {
  const parts = splitFractions(children);
  return parts.map((part, i) => {
    if (part.type === "text") return i > 0 ? part.value.replace(PUNCTUATION, "") : part.value;
    // A comma or full stop stays on the same line as the fraction before it.
    const next = parts[i + 1];
    const punctuation = next?.type === "text" ? PUNCTUATION.exec(next.value)?.[0] : undefined;
    return (
      <span key={i} className="whitespace-nowrap">
        <span className="sr-only">{`${part.top} per ${part.bottom}`}</span>
        <span className="fraction" aria-hidden>
          <span>{part.top}</span>
          <span>{part.bottom}</span>
        </span>
        {punctuation}
      </span>
    );
  });
}
