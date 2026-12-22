"use client";

import { useId, type CSSProperties } from "react";

interface Props {
  label: string;
  value: number;
  min?: number;
  max?: number;
  unit?: string;
  onChange: (value: number) => void;
}

export function Slider({ label, value, min = 0, max = 100, unit = "", onChange }: Props) {
  const id = useId();
  return (
    <div>
      <div className="flex justify-between gap-2 font-bold">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="tabular-nums">
          {value}
          {unit}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={value}
        className="slider"
        style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
