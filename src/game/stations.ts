import * as THREE from "three";
import { figureUri } from "@/lib/figure";
import { LEVELS, PAD_COLORS } from "@/lib/levels";
import { optionLetter } from "@/lib/text";
import type { AnswerRecord, PublicQuestion } from "@/lib/types";
import { BlockBuilder } from "./builder";
import { canvasTexture, checkMark, createCanvas, DISPLAY_FONT, disposeSprite, drawRichText, INK, numberMarker } from "./labels";
import { facing, place, SLICE_Y, sliceFrames, type Slot, type Spot } from "./layout";
import { boxCollider, type Collider, type Physics } from "./physics";

const RIGHT = "#1f9d4d";
const WRONG = "#d2342a";
const BOX = "#7b4fd0";
/** Board of a closed box, in a light tone of the box itself. */
const SEALED = "#d8c6fc";

/** Seconds from touching a mystery box until it has vanished. */
export const OPENING_TIME = 0.95;

const letterTextures = new Map<number, THREE.Texture>();
function letterTexture(index: number) {
  let texture = letterTextures.get(index);
  if (!texture) {
    const { canvas, g } = createCanvas(128, 128);
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "rgba(22,35,59,.22)";
    g.lineWidth = 10;
    g.strokeRect(5, 5, 118, 118);
    g.fillStyle = INK;
    g.font = `92px ${DISPLAY_FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(optionLetter(index), 64, 70);
    texture = canvasTexture(canvas);
    letterTextures.set(index, texture);
  }
  return texture;
}

/** A closed box with question marks: the question stays a surprise until it is opened. */
class MysteryBox {
  readonly group = new THREE.Group();
  private readonly lid: THREE.Mesh;
  private timer = -1;

  constructor(brick: THREE.Material) {
    const { canvas, g } = createCanvas(256, 256);
    g.fillStyle = BOX;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#ffc81f";
    g.lineWidth = 22;
    g.strokeRect(11, 11, 234, 234);
    g.font = `190px ${DISPLAY_FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = 22;
    g.strokeStyle = INK;
    g.strokeText("?", 128, 140);
    g.fillStyle = "#ffffff";
    g.fillText("?", 128, 140);
    const side = new THREE.MeshLambertMaterial({ map: canvasTexture(canvas), emissive: 0x3a1f7a, emissiveIntensity: 0.5 });
    const plain = new THREE.MeshLambertMaterial({ color: BOX });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.1, 2.4), [side, side, plain, plain, side, side]);
    body.castShadow = true;

    const builder = new BlockBuilder();
    builder.box(0, 0, 0, 2.75, 0.5, 2.75, 0xffc81f, { studs: true });
    builder.box(0, 0.45, 0, 2.8, 0.14, 0.5, 0xe13b2b);
    builder.box(0, 0.45, 0, 0.5, 0.14, 2.8, 0xe13b2b);
    for (const way of [-1, 1]) builder.ball(way * 0.42, 0.78, 0, 0.42, 0.28, 0.24, 0xe13b2b);
    this.lid = builder.mesh(brick);
    this.group.add(body, this.lid);
    this.reset();
  }

  reset() {
    this.timer = -1;
    this.group.visible = true;
    this.group.scale.setScalar(1);
    this.group.rotation.set(0, 0, 0);
    this.lid.position.set(0, 1, 0);
    this.lid.rotation.set(0, 0, 0);
  }

  open() {
    this.timer = 0;
  }

  hide() {
    this.group.visible = false;
  }

  draw(time: number, dt: number) {
    if (!this.group.visible) return;
    if (this.timer < 0) {
      this.group.position.y = 2 + Math.sin(time * 2.2) * 0.16;
      this.group.rotation.y = Math.sin(time * 0.9) * 0.35;
      return;
    }
    // Rattle, throw the lid off, then shrink away.
    this.timer += dt;
    const t = this.timer;
    this.group.rotation.z = t < 0.46 ? Math.sin(t * 48) * 0.13 * Math.min(1, t * 4) : 0;
    const flight = Math.max(0, t - 0.46);
    this.lid.position.y = 1 + flight * 13 - flight * flight * 11;
    this.lid.rotation.x = flight * 7;
    const shrink = 1 - Math.min(1, Math.max(0, (t - 0.62) / (OPENING_TIME - 0.62)));
    this.group.scale.setScalar(Math.max(0.01, shrink));
    if (t >= OPENING_TIME) this.hide();
  }
}

const beamGeometry = new THREE.CylinderGeometry(2.6, 2.6, 70, 24, 1, true).translate(0, 35, 0);
const beamMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  vertexShader: "varying float h; void main() { h = position.y / 70.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: "varying float h; void main() { gl_FragColor = vec4(1.0, 0.8, 0.2, 0.42 * pow(1.0 - h, 1.6)); }",
});

interface Pad {
  mesh: THREE.Mesh;
  material: THREE.MeshLambertMaterial;
  x: number;
  z: number;
}

/** A question board with a mystery box that turns into one floor pad per answer. */
export class Station {
  readonly group = new THREE.Group();
  readonly spot: Spot;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Base of the climb, for stations that stand on a tower. */
  readonly climb: { x: number; z: number } | null;
  private readonly yaw: number;
  private readonly box: MysteryBox;
  private readonly boxCollider: Collider;
  private readonly boxAt: [number, number];
  private pads: Pad[] = [];
  private padRow = new THREE.Group();
  private rise = 1;
  private colliders: Collider[] = [];
  private padColliders: Collider[] = [];
  private beam = new THREE.Mesh(beamGeometry, beamMaterial);
  private marker: THREE.Sprite | null = null;
  private canvas: ReturnType<typeof createCanvas>;
  private texture: THREE.CanvasTexture;

  constructor(
    slot: Slot,
    readonly level: number,
    /** Positions of this station's questions in play order. */
    readonly numbers: number[],
    private physics: Physics,
    brick: THREE.Material,
  ) {
    const frame = sliceFrames[level];
    [this.x, this.z] = place(frame, slot.t, slot.r);
    this.y = SLICE_Y[level] + slot.h + (slot.h ? 0 : 0.42);
    this.yaw = facing(frame, slot.face[0], slot.face[1]);
    const [sx, sz] = this.world(0, 5.4);
    this.spot = { x: sx, y: this.y + 0.4, z: sz, yaw: this.yaw + Math.PI };
    if (slot.climb) {
      const [x, z] = place(frame, slot.climb[0], slot.climb[1]);
      this.climb = { x, z };
    } else this.climb = null;

    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;

    const { color, card } = LEVELS[level - 1];
    const base = new BlockBuilder();
    base.box(0, 0, 0.4, 15, 0.3, 12.6, new THREE.Color(card).lerp(new THREE.Color("#ffffff"), 0.18), { studs: true });
    base.box(0, 0, -5.6, 15, 0.45, 1.2, color);
    for (const side of [-1, 1]) base.box(side * 5.2, 0.3, -5.2, 0.5, 7.2, 0.5, INK);
    base.box(0, 1.6, -5.2, 10.2, 5.95, 0.36, INK);
    base.box(0, 7.4, -5.2, 11.2, 0.4, 0.6, color);
    this.group.add(base.mesh(brick));
    this.solid(0, 0.4, 0, 15, 0.3, 12.6);
    this.solid(0, -5.2, 0.3, 10.8, 7.5, 0.6);

    this.canvas = createCanvas(1024, 576);
    this.texture = canvasTexture(this.canvas.canvas);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(9.8, 5.5), new THREE.MeshBasicMaterial({ map: this.texture }));
    screen.position.set(0, 4.55, -5);
    this.group.add(screen, this.padRow);

    this.box = new MysteryBox(brick);
    this.box.group.position.z = 0.6;
    this.group.add(this.box.group);
    this.boxAt = this.world(0, 0.6);
    this.boxCollider = this.solid(0, 0.6, 0.3, 2.6, 3, 2.6);

    this.beam.visible = false;
    this.group.add(this.beam);
  }

  private world(lx: number, lz: number): [number, number] {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return [this.x + lx * c + lz * s, this.z - lx * s + lz * c];
  }

  private solid(lx: number, lz: number, h: number, sx: number, sy: number, sz: number): Collider {
    const [x, z] = this.world(lx, lz);
    const c = this.physics.add(boxCollider(x, this.y + h, z, sx, sy, sz, this.yaw));
    c.camera = false;
    this.colliders.push(c);
    return c;
  }

  /** Puts a closed box here. The board only shows which number is waiting. */
  seal(number: number) {
    this.clearPads();
    this.box.reset();
    this.boxCollider.on = true;
    this.setMarker(numberMarker(String(number), "#f07f13"));
    this.paint(number, null, null);
  }

  openBox() {
    this.box.open();
    this.boxCollider.on = false;
  }

  /** Reveals a question on the board and raises its answer pads. */
  show(question: PublicQuestion, number: number) {
    this.clearPads();
    this.box.hide();
    this.boxCollider.on = false;
    const count = question.options.length;
    question.options.forEach((_, i) => {
      const lx = (i - (count - 1) / 2) * (count > 4 ? 2.85 : 3.4);
      const size = count > 4 ? 2.4 : 2.7;
      const material = new THREE.MeshLambertMaterial({ color: PAD_COLORS[i], map: letterTexture(i) });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, 0.34, size), material);
      mesh.position.set(lx, 0.47, 0.6);
      mesh.receiveShadow = true;
      this.padRow.add(mesh);
      const [x, z] = this.world(lx, 0.6);
      this.pads.push({ mesh, material, x, z });
      this.padColliders.push(this.solid(lx, 0.6, 0.3, size, 0.34, size));
    });
    this.rise = 0;
    this.setMarker(numberMarker(String(number), "#f07f13"));
    this.paint(number, question, null);
  }

  /** Marks the question as done with a tick, whether the answer was right or not. */
  finish(question: PublicQuestion, number: number, answer: AnswerRecord) {
    if (this.pads.length === 0) this.show(question, number);
    this.pads.forEach((pad, i) => {
      const color = i === answer.correctIndex ? RIGHT : i === answer.choice ? WRONG : "#b9c4cf";
      pad.material.color.set(color);
      pad.material.emissive.set(i === answer.correctIndex ? RIGHT : "#000000");
      pad.material.emissiveIntensity = 0.5;
    });
    this.setMarker(numberMarker("✓", RIGHT));
    this.paint(number, question, answer);
  }

  private setMarker(marker: THREE.Sprite) {
    if (this.marker) disposeSprite(this.marker);
    this.marker = marker;
    marker.position.set(0, 10.4, -5.2);
    this.group.add(marker);
  }

  private clearPads() {
    for (const pad of this.pads) {
      pad.mesh.removeFromParent();
      pad.mesh.geometry.dispose();
      pad.material.dispose();
    }
    for (const c of this.padColliders) this.physics.remove(c);
    this.colliders = this.colliders.filter((c) => !this.padColliders.includes(c));
    this.pads = [];
    this.padColliders = [];
  }

  private paint(number: number, question: PublicQuestion | null, answer: AnswerRecord | null) {
    const { g } = this.canvas;
    const { color, card } = LEVELS[this.level - 1];
    const draw = (picture: HTMLImageElement | null) => {
      g.fillStyle = question ? card : SEALED;
      g.fillRect(0, 0, 1024, 576);
      g.fillStyle = answer ? RIGHT : question ? color : BOX;
      g.fillRect(0, 0, 1024, 118);
      g.fillStyle = "#ffffff";
      g.font = `76px ${DISPLAY_FONT}`;
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.fillText(`Soal ${number}`, 40, 64);
      g.textAlign = "right";
      g.font = `56px ${DISPLAY_FONT}`;
      g.fillText(answer ? "Selesai" : `Level ${this.level}`, answer ? 890 : 984, 64);
      if (answer) checkMark(g, 940, 58, 62);
      if (!question) {
        g.fillStyle = BOX;
        g.textAlign = "center";
        g.font = `290px ${DISPLAY_FONT}`;
        g.fillText("?", 512, 308);
        g.fillStyle = INK;
        g.font = `52px ${DISPLAY_FONT}`;
        g.fillText("Buka kotak misterinya!", 512, 514);
        this.texture.needsUpdate = true;
        return;
      }
      g.textAlign = "left";
      if (picture) {
        const scale = Math.min(330 / picture.width, 400 / picture.height);
        const [w, h] = [picture.width * scale, picture.height * scale];
        g.drawImage(picture, 985 - w, 347 - h / 2, w, h);
      }
      g.fillStyle = INK;
      drawRichText(g, question.text, 40, 146, picture ? 590 : 940, question.text.length > 130 ? 40 : 50);
      if (answer) {
        const verdict = answer.correct ? "Jawabanmu benar" : "Jawabanmu belum tepat";
        g.font = `54px ${DISPLAY_FONT}`;
        g.fillStyle = answer.correct ? RIGHT : WRONG;
        g.beginPath();
        g.roundRect(40, 480, g.measureText(verdict).width + 48, 74, 16);
        g.fill();
        g.fillStyle = "#ffffff";
        g.fillText(verdict, 64, 520);
      }
      this.texture.needsUpdate = true;
    };
    draw(null);
    const source = question && (question.image ?? (question.visual && figureUri(question.visual)));
    if (!source) return;
    const picture = new Image();
    picture.onload = () => draw(picture);
    picture.src = source;
  }

  /** Raises the chosen pad's brightness while it is selected. */
  select(option: number | null) {
    this.pads.forEach((pad, i) => {
      const on = i === option;
      pad.material.emissive.set(on ? PAD_COLORS[i] : "#000000");
      pad.material.emissiveIntensity = on ? 0.65 : 0;
      pad.mesh.position.y = on ? 0.38 : 0.47;
    });
  }

  setTarget(on: boolean) {
    this.beam.visible = on;
  }

  /** Index of the pad under a position, or null. */
  padAt(x: number, y: number, z: number): number | null {
    if (Math.abs(y - this.y - 0.64) > 0.5) return null;
    const found = this.pads.findIndex((pad) => Math.hypot(pad.x - x, pad.z - z) < 1.45);
    return found < 0 ? null : found;
  }

  contains(x: number, y: number, z: number): boolean {
    return Math.hypot(x - this.x, z - this.z) < 7.6 && y > this.y - 1 && y < this.y + 5;
  }

  boxDistance(x: number, z: number): number {
    return Math.hypot(this.boxAt[0] - x, this.boxAt[1] - z);
  }

  draw(time: number, dt: number) {
    this.box.draw(time + this.x, dt);
    if (this.rise < 1) {
      this.rise = Math.min(1, this.rise + dt * 2.6);
      this.padRow.position.y = -0.6 * (1 - this.rise) ** 2;
    }
  }

  dispose() {
    this.clearPads();
    for (const c of this.colliders) this.physics.remove(c);
    if (this.marker) disposeSprite(this.marker);
    this.texture.dispose();
    this.group.removeFromParent();
  }
}
