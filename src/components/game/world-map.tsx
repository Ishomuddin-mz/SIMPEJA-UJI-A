"use client";

import { useEffect, useRef } from "react";
import { Modal } from "@/components/modal";
import type { Engine, MapData } from "@/game/engine";
import { CENTER_R, R_OUT, SLICE_COLORS, sliceOutline } from "@/game/layout";
import { useGame } from "@/game/store";
import { LEVELS } from "@/lib/levels";

/** Metres shown from edge to edge. */
const SPAN = R_OUT * 2 + 20;
const STATES: Record<MapData["stations"][number]["state"], string> = {
  target: "#ffc81f",
  open: "#ffffff",
  done: "#1a8743",
  locked: "#7d8ba0",
};

let shapes: Path2D[] | null = null;

function slicePaths(): Path2D[] {
  return (shapes ??= SLICE_COLORS.map((_, i) => {
    const path = new Path2D();
    sliceOutline(i).forEach(([x, z], n) => (n ? path.lineTo(x, z) : path.moveTo(x, z)));
    path.closePath();
    return path;
  }));
}

function paint(g: CanvasRenderingContext2D, size: number, data: MapData, now: number, detailed: boolean) {
  const scale = size / SPAN;
  g.setTransform(scale, 0, 0, scale, size / 2, size / 2);
  const disc = (x: number, z: number, r: number, fill: string, stroke?: string, width = 0) => {
    g.beginPath();
    g.arc(x, z, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    if (!stroke) return;
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.stroke();
  };
  disc(0, 0, SPAN / 2, "#1597cf");
  slicePaths().forEach((path, i) => {
    g.fillStyle = SLICE_COLORS[i];
    g.fill(path);
    // Slices still ahead are dimmed; the pizza lights up level by level.
    if (i > data.level) {
      g.fillStyle = "rgb(14 28 54 / 0.62)";
      g.fill(path);
    }
    g.strokeStyle = i > data.level ? "#6b5a3e" : "#c87a2a";
    g.lineWidth = 4;
    g.stroke(path);
  });
  disc(0, 0, CENTER_R, "#ffffff", "#ffc81f", 7);

  const big = detailed ? 8 : 11;
  for (const { x, z, label, state } of data.stations) {
    if (state === "locked" && !detailed) continue;
    const pulse = state === "target" ? 1.15 + Math.sin(now * 0.006) * 0.2 : detailed || state === "done" ? 1 : 0.72;
    disc(x, z, big * pulse, STATES[state], "#16233b", detailed ? 1.6 : 3);
    if (state === "done") {
      // A tick, so finished questions stand out without relying on colour.
      g.strokeStyle = "#ffffff";
      g.lineWidth = big * pulse * 0.32;
      g.lineCap = g.lineJoin = "round";
      g.beginPath();
      g.moveTo(x - big * pulse * 0.45, z);
      g.lineTo(x - big * pulse * 0.08, z + big * pulse * 0.38);
      g.lineTo(x + big * pulse * 0.48, z - big * pulse * 0.38);
      g.stroke();
      continue;
    }
    if (!detailed && state !== "target") continue;
    g.fillStyle = "#16233b";
    g.font = `${detailed ? 11 : 17}px "Lilita One", sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, x, z + 1);
  }
  for (const { x, z } of data.others) disc(x, z, detailed ? 4 : 6.5, "#7b4fd0", "#ffffff", detailed ? 1.5 : 2.5);

  const { x, z, heading } = data.me;
  const k = detailed ? 0.7 : 1.15;
  g.save();
  g.translate(x, z);
  g.rotate(-heading);
  g.scale(k, k);
  g.beginPath();
  g.moveTo(0, 13);
  g.lineTo(9.5, -10);
  g.lineTo(0, -5);
  g.lineTo(-9.5, -10);
  g.closePath();
  g.fillStyle = "#e13b2b";
  g.strokeStyle = "#ffffff";
  g.lineWidth = 3;
  g.stroke();
  g.fill();
  g.restore();
}

export function WorldMap({ engine, className, detailed = false }: { engine: Engine; className?: string; detailed?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current!;
    const g = element.getContext("2d")!;
    let request = 0;
    let last = 0;
    const draw = (now: number) => {
      request = requestAnimationFrame(draw);
      if (now - last < 70) return;
      last = now;
      const size = Math.round(element.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (element.width !== size) element.width = element.height = size;
      if (size > 0) paint(g, size, engine.mapData(), now, detailed);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [engine, detailed]);
  return <canvas ref={canvas} aria-hidden className={`block rounded-full ${className ?? ""}`} />;
}

const LEGEND: [string, string][] = [
  ["#e13b2b", "Kamu"],
  ["#7b4fd0", "Pemain lain"],
  [STATES.target, "Soal berikutnya"],
  [STATES.open, "Kotak belum dibuka"],
  [STATES.done, "Selesai dikerjakan"],
];

export function MapDialog({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const level = useGame((s) => s.level);
  const total = useGame((s) => s.session?.questions.length ?? 0);
  const names = ["Sekolah (mulai)", ...LEVELS.slice(0, total).map((item, i) => `Level ${i + 1}: ${item.name}`)];
  return (
    <Modal title="Peta pulau" onClose={onClose} width="46rem">
      <div className="flex flex-wrap items-center justify-center gap-6">
        <WorldMap engine={engine} detailed className="aspect-square w-[min(24rem,62dvh,100%)]" />
        <div className="grid grow basis-52 gap-5 short:grid-cols-2 short:gap-3">
          <ul className="grid content-start gap-1.5">
            {names.map((name, i) => (
              <li key={name} className={`flex items-center gap-2.5 ${i > level ? "text-ink-soft" : "font-bold"}`}>
                <span className="size-5 shrink-0 rounded-md border-2 border-ink" style={{ background: SLICE_COLORS[i] }} />
                {name}
                {i > level && <span className="text-sm">terkunci</span>}
              </li>
            ))}
          </ul>
          <ul className="grid content-start gap-1.5">
            {LEGEND.map(([color, text]) => (
              <li key={text} className="flex items-center gap-2.5">
                <span className="mx-0.5 size-4 shrink-0 rounded-full border-2 border-ink" style={{ background: color }} />
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
