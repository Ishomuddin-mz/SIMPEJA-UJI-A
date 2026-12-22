import type { FractionVisual, VisualKind } from "./types";

/*
 * Fraction pictures are drawn from numbers instead of stored as images, so the
 * count of slices is always exact. The same SVG feeds the page and the boards
 * inside the 3D world.
 */

const TAU = Math.PI * 2;
const START = -Math.PI / 2;

export const VISUAL_NAMES: Record<VisualKind, string> = {
  pizza: "Pizza",
  cokelat: "Cokelat",
  lingkaran: "Lingkaran",
};

function point(r: number, angle: number) {
  return `${(120 + r * Math.cos(angle)).toFixed(2)} ${(120 + r * Math.sin(angle)).toFixed(2)}`;
}

function wedge(r: number, from: number, to: number) {
  return `M120 120L${point(r, from)}A${r} ${r} 0 ${to - from > Math.PI ? 1 : 0} 1 ${point(r, to)}Z`;
}

function cuts(parts: number, r: number, stroke: string, width: number) {
  let out = "";
  for (let i = 0; i < parts; i++) {
    out += `<path d="M120 120L${point(r, START + (i * TAU) / parts)}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`;
  }
  return out;
}

function pepperoni(r: number, angle: number, size: number) {
  const [x, y] = point(r, angle).split(" ");
  return `<circle cx="${x}" cy="${y}" r="${size.toFixed(1)}" fill="#cf3a2c"/><circle cx="${x}" cy="${y}" r="${(size * 0.55).toFixed(1)}" fill="#e2604c"/>`;
}

function pizza({ parts, shaded }: FractionVisual) {
  const step = TAU / parts;
  let out = "";
  for (let i = 0; i < parts; i++) {
    const from = START + i * step;
    const mid = from + step / 2;
    const on = i < shaded;
    out += `<path d="${wedge(110, from, from + step)}" fill="${on ? "#c87a2a" : "#e9d8bb"}"/>`;
    out += `<path d="${wedge(95, from, from + step)}" fill="${on ? "#ffc845" : "#fcf6ea"}"/>`;
    if (!on) continue;
    const room = Math.sin(Math.min(step, Math.PI) / 2);
    out += pepperoni(68, mid, Math.min(15, 68 * room * 0.5));
    if (step > 0.62) out += pepperoni(38, mid, Math.min(10, 38 * room * 0.5));
    if (step > 1) out += pepperoni(80, mid - step * 0.32, 9) + pepperoni(80, mid + step * 0.32, 9);
  }
  return out + cuts(parts, 110, "#7a4a1f", 4) + `<circle cx="120" cy="120" r="110" fill="none" stroke="#7a4a1f" stroke-width="5"/>`;
}

function circle({ parts, shaded }: FractionVisual) {
  const step = TAU / parts;
  let out = "";
  for (let i = 0; i < parts; i++) {
    const from = START + i * step;
    out += `<path d="${wedge(110, from, from + step)}" fill="${i < shaded ? "#e5382a" : "#ffffff"}"/>`;
  }
  return out + cuts(parts, 110, "#16233b", 5) + `<circle cx="120" cy="120" r="110" fill="none" stroke="#16233b" stroke-width="6"/>`;
}

function chocolate({ parts, shaded }: FractionVisual) {
  let rows = 1;
  for (let r = 2; r * r <= parts; r++) if (parts % r === 0) rows = r;
  const cols = parts / rows;
  const w = 220 / cols;
  const h = Math.min(220 / rows, Math.max(w, 90));
  const top = 120 - (h * rows) / 2;
  let out = `<rect x="6" y="${top - 4}" width="228" height="${h * rows + 8}" rx="12" fill="#3f2314"/>`;
  for (let i = 0; i < parts; i++) {
    const x = 10 + (i % cols) * w;
    const y = top + Math.floor(i / cols) * h;
    const on = i < shaded;
    const box = (inset: number, fill: string) =>
      `<rect x="${(x + inset).toFixed(1)}" y="${(y + inset).toFixed(1)}" width="${(w - inset * 2).toFixed(1)}" height="${(h - inset * 2).toFixed(1)}" rx="6" fill="${fill}"/>`;
    const inner = Math.min(w, h) * 0.17;
    out += box(3, on ? "#7a4425" : "#f3e6d8") + box(inner, on ? "#93572f" : "#fffaf3");
  }
  return out;
}

const DRAW: Record<VisualKind, (visual: FractionVisual) => string> = {
  pizza,
  cokelat: chocolate,
  lingkaran: circle,
};

export function figureUri(visual: FractionVisual): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">${DRAW[visual.kind](visual)}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function figureAlt({ kind, parts, shaded }: FractionVisual): string {
  return `${VISUAL_NAMES[kind]} yang dibagi menjadi ${parts} bagian sama besar, ${shaded} bagian diwarnai.`;
}
