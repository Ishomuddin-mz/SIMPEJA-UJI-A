import * as THREE from "three";
import { splitFractions } from "@/lib/text";

export const DISPLAY_FONT = '"Lilita One", "Arial Black", sans-serif';
export const BODY_FONT = 'Andika, "Trebuchet MS", sans-serif';
export const INK = "#16233b";

/** Canvas text silently falls back unless the fonts are ready first. */
export async function loadFonts() {
  await Promise.all([document.fonts.load(`40px ${DISPLAY_FONT}`), document.fonts.load(`700 40px ${BODY_FONT}`)]).catch(() => undefined);
}

export function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, g: canvas.getContext("2d")! };
}

export function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

type Piece = { text: string; top?: string; bottom?: string; width: number };

/** Draws wrapped text with stacked fractions and returns the height used. */
export function drawRichText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, size: number): number {
  const small = size * 0.78;
  const setFont = (px: number) => (g.font = `700 ${px}px ${BODY_FONT}`);
  setFont(size);
  const space = g.measureText(" ").width;

  const pieces: Piece[] = [];
  for (const part of splitFractions(text)) {
    if (part.type === "fraction") {
      setFont(small);
      const width = Math.max(g.measureText(part.top).width, g.measureText(part.bottom).width) + size * 0.3;
      pieces.push({ text: "", top: part.top, bottom: part.bottom, width });
      setFont(size);
    } else {
      for (const word of part.value.split(/\s+/).filter(Boolean)) pieces.push({ text: word, width: g.measureText(word).width });
    }
  }

  const lines: Piece[][] = [[]];
  let used = 0;
  for (const piece of pieces) {
    // Punctuation after a fraction stays attached to it.
    const glued = /^[,.;:!?]/.test(piece.text);
    if (!glued && used > 0 && used + space + piece.width > maxWidth) {
      lines.push([]);
      used = 0;
    }
    lines[lines.length - 1].push(piece);
    used += piece.width + (used > 0 && !glued ? space : 0);
  }

  g.textBaseline = "middle";
  let top = y;
  for (const line of lines) {
    const height = size * (line.some((piece) => piece.top) ? 2 : 1.35);
    const middle = top + height / 2;
    let left = x;
    line.forEach((piece, i) => {
      if (i > 0 && !/^[,.;:!?]/.test(piece.text)) left += space;
      if (piece.top) {
        setFont(small);
        g.textAlign = "center";
        g.fillText(piece.top, left + piece.width / 2, middle - small * 0.56);
        g.fillText(piece.bottom!, left + piece.width / 2, middle + small * 0.68);
        g.fillRect(left, middle - size * 0.035, piece.width, size * 0.09);
        g.textAlign = "left";
        setFont(size);
      } else g.fillText(piece.text, left, middle);
      left += piece.width;
    });
    top += height;
  }
  return top - y;
}

function sprite(canvas: HTMLCanvasElement, height: number): THREE.Sprite {
  const material = new THREE.SpriteMaterial({ map: canvasTexture(canvas), transparent: true, depthWrite: false });
  const result = new THREE.Sprite(material);
  result.scale.set((height * canvas.width) / canvas.height, height, 1);
  return result;
}

export function disposeSprite(target: THREE.Sprite) {
  target.removeFromParent();
  target.material.map?.dispose();
  target.material.dispose();
}

export function nameTag(name: string): THREE.Sprite {
  const { canvas, g } = createCanvas(512, 96);
  g.font = `56px ${DISPLAY_FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = 14;
  g.strokeStyle = INK;
  g.strokeText(name, 256, 50, 480);
  g.fillStyle = "#ffffff";
  g.fillText(name, 256, 50, 480);
  return sprite(canvas, 0.62);
}

export function speechBubble(text: string): THREE.Sprite {
  const { canvas, g } = createCanvas(512, 160);
  g.font = `700 52px ${BODY_FONT}`;
  const width = Math.min(496, g.measureText(text).width + 64);
  const left = (512 - width) / 2;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.roundRect(left, 8, width, 100, 28);
  g.moveTo(236, 106);
  g.lineTo(276, 106);
  g.lineTo(256, 146);
  g.fill();
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 256, 60, width - 40);
  return sprite(canvas, 1.15);
}

/** Draws a thick tick centred on (x, y) in the current fill colour. */
export function checkMark(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.save();
  g.strokeStyle = g.fillStyle;
  g.lineWidth = size * 0.24;
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  g.moveTo(x - size * 0.38, y + size * 0.04);
  g.lineTo(x - size * 0.08, y + size * 0.32);
  g.lineTo(x + size * 0.4, y - size * 0.32);
  g.stroke();
  g.restore();
}

/** Round marker that floats above a station: its number, or a tick once it is done. */
export function numberMarker(text: string, fill: string): THREE.Sprite {
  const { canvas, g } = createCanvas(160, 160);
  g.beginPath();
  g.arc(80, 80, 70, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = "#ffffff";
  g.stroke();
  g.font = `84px ${DISPLAY_FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  if (text === "✓") checkMark(g, 80, 82, 88);
  else g.fillText(text, 80, 86, 110);
  return sprite(canvas, 2.6);
}
