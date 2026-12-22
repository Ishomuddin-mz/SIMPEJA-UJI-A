import Image from "next/image";
import { figureAlt, figureUri } from "@/lib/figure";
import type { FractionVisual } from "@/lib/types";

interface Props {
  visual: FractionVisual | null;
  image: string | null;
  className?: string;
}

export function QuestionFigure({ visual, image, className = "" }: Props) {
  if (!image && !visual) return null;
  return (
    <Image
      src={image ?? figureUri(visual!)}
      alt={image ? "Gambar untuk soal ini" : figureAlt(visual!)}
      width={240}
      height={240}
      unoptimized
      className={`object-contain ${image ? "rounded-xl" : ""} ${className}`}
    />
  );
}
