import * as THREE from "three";
import { LEVELS } from "@/lib/levels";
import { BlockBuilder, pieSlice } from "./builder";
import { canvasTexture, createCanvas, DISPLAY_FONT, INK } from "./labels";
import { crossFrames, HALF_GAP, place, SLICE_Y, sliceFrames, SLOTS, VOLCANO, type Point } from "./layout";
import { BODY_H, BODY_R, boxCollider, roundCollider, type Body, type Collider, type Physics } from "./physics";
import { Zone } from "./zone";

const TAU = Math.PI * 2;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Moves by the shared clock, so every player sees platforms in the same place. */
interface Moving {
  step(t: number, dt: number): void;
  draw(dt: number): void;
}

class Platform implements Moving {
  constructor(
    readonly mesh: THREE.Object3D,
    readonly collider: Collider,
    private home: [number, number, number],
    private travel: [number, number, number],
    private period: number,
    private phase: number,
    /** Lifts wait at both ends; other platforms swing back and forth. */
    private lift: boolean,
  ) {}

  step(t: number) {
    const turn = TAU * (t / this.period + this.phase);
    let k = Math.sin(turn);
    if (this.lift) {
      k = clamp01((0.5 - 0.5 * Math.cos(turn) - 0.14) / 0.72);
      k = k * k * (3 - 2 * k);
    }
    const c = this.collider;
    const thickness = c.y1 - c.y0;
    const x = this.home[0] + this.travel[0] * k;
    const y = this.home[1] + this.travel[1] * k;
    const z = this.home[2] + this.travel[2] * k;
    // After a pause the clock may leap; never drag a rider along with it.
    const leap = Math.abs(x - c.x) + Math.abs(y - c.y1) + Math.abs(z - c.z) > 1.5;
    c.dx = leap ? 0 : x - c.x;
    c.dy = leap ? 0 : y - c.y1;
    c.dz = leap ? 0 : z - c.z;
    c.x = x;
    c.z = z;
    c.y1 = y;
    c.y0 = y - thickness;
  }

  draw() {
    this.mesh.position.set(this.collider.x, this.collider.y1, this.collider.z);
  }
}

class CrumblingTile implements Moving {
  private state: "whole" | "shaking" | "gone" = "whole";
  private timer = 0;

  constructor(
    private mesh: THREE.Object3D,
    private collider: Collider,
    private delay: number,
  ) {
    collider.onStand = () => {
      if (this.state !== "whole") return;
      this.state = "shaking";
      this.timer = 0;
    };
  }

  step(_t: number, dt: number) {
    if (this.state === "whole") return;
    this.timer += dt;
    if (this.state === "shaking" && this.timer > this.delay) {
      this.state = "gone";
      this.timer = 0;
      this.collider.on = false;
    } else if (this.state === "gone" && this.timer > 2.4) {
      this.state = "whole";
      this.collider.on = true;
    }
  }

  draw() {
    const { x, y1, z } = this.collider;
    const shake = this.state === "shaking" ? 0.07 : 0;
    const back = this.state === "gone" ? clamp01((this.timer - 2.1) / 0.3) : 1;
    const falling = this.state === "gone" && this.timer < 1;
    this.mesh.position.set(
      x + Math.sin(this.timer * 61) * shake,
      falling ? y1 - 18 * this.timer * this.timer : y1,
      z + Math.cos(this.timer * 53) * shake,
    );
    this.mesh.visible = falling || back > 0;
    this.mesh.scale.setScalar(falling ? 1 : Math.max(back, 0.01));
  }
}

export class Sweeper implements Moving {
  private angle = 0;

  constructor(
    private mesh: THREE.Object3D,
    private x: number,
    private y: number,
    private z: number,
    private half: number,
    private speed: number,
  ) {}

  step(t: number) {
    this.angle = (t * this.speed) % TAU;
  }

  draw() {
    this.mesh.rotation.y = this.angle;
  }

  /** Direction in which the bar pushes the body, or null when it misses. */
  hit(b: Body): Point | null {
    if (b.y > this.y + 0.8 || b.y + BODY_H < this.y + 0.3) return null;
    const dx = b.x - this.x;
    const dz = b.z - this.z;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    if (Math.abs(dx * c - dz * s) > this.half + 0.2 || Math.abs(dx * s + dz * c) > 0.22 + BODY_R) return null;
    const reach = (Math.hypot(dx, dz) || 1) * Math.sign(this.speed);
    return [dz / reach, -dx / reach];
  }
}

export class Gate implements Moving {
  private shown = 1;

  constructor(
    private barrier: THREE.Object3D,
    private collider: Collider,
  ) {}

  set open(open: boolean) {
    this.collider.on = !open;
  }

  step() {}

  draw(dt: number) {
    this.shown += ((this.collider.on ? 1 : 0) - this.shown) * (1 - Math.exp(-dt * 3));
    this.barrier.visible = this.shown > 0.02;
    this.barrier.scale.y = Math.max(0.01, this.shown);
  }
}

export class Boost implements Moving {
  private wait = 0;

  constructor(
    private mesh: THREE.Object3D,
    readonly x: number,
    readonly y: number,
    readonly z: number,
  ) {}

  step(t: number, dt: number) {
    this.wait = Math.max(0, this.wait - dt);
    this.mesh.rotation.y = t * 2.4;
    this.mesh.position.y = this.y + 1.1 + Math.sin(t * 2.6) * 0.18;
  }

  draw() {
    this.mesh.visible = this.wait === 0;
  }

  take(b: Body): boolean {
    if (this.wait > 0 || Math.hypot(b.x - this.x, b.z - this.z) > 1.3 || Math.abs(b.y - this.y) > 2) return false;
    this.wait = 9;
    return true;
  }
}

/** Help that stays hidden until a player has struggled for a while. */
class Helper {
  constructor(
    private mesh: THREE.Object3D,
    private colliders: Collider[],
  ) {
    this.visible = false;
  }

  get visible() {
    return this.mesh.visible;
  }

  set visible(visible: boolean) {
    this.mesh.visible = visible;
    for (const c of this.colliders) c.on = visible;
  }
}

/* ---------- Course description ---------- */

interface Piece {
  kind: "solid" | "slide" | "lift" | "crumble" | "drum";
  a: number;
  b: number;
  /** Width, or radius for drums. */
  size: number;
  /** Top height; crossings fill this in from the slope between both slices. */
  h?: number;
  move?: { a?: number; b?: number; up?: number; period: number; phase?: number };
  /** Rotation speed of the bar on a drum. */
  spin?: number;
  delay?: number;
}

/** Each crossing adds a new difficulty on top of the previous one. */
const CROSSINGS: Piece[][] = [
  [
    { kind: "solid", a: -11.6, b: 0, size: 4.2 },
    { kind: "solid", a: -5.8, b: 1.6, size: 4.2 },
    { kind: "solid", a: 0, b: -1.4, size: 4.2 },
    { kind: "solid", a: 5.8, b: 1.2, size: 4.2 },
    { kind: "solid", a: 11.6, b: 0, size: 4.2 },
  ],
  [
    { kind: "slide", a: -10.6, b: 0, size: 4, move: { b: 3.2, period: 5.4 } },
    { kind: "solid", a: -3.8, b: 0, size: 3.8 },
    { kind: "slide", a: 3.4, b: 0, size: 4, move: { b: -3.6, period: 4.8 } },
    { kind: "slide", a: 10.6, b: 0, size: 4, move: { up: 0.9, period: 4.2 } },
  ],
  [
    { kind: "crumble", a: -12.2, b: 0, size: 3.5, delay: 1.1 },
    { kind: "crumble", a: -6.7, b: 2.2, size: 3.5, delay: 1.1 },
    { kind: "solid", a: -1.2, b: 0, size: 3.8 },
    { kind: "crumble", a: 4.4, b: -2.2, size: 3.5, delay: 1 },
    { kind: "crumble", a: 10, b: 0, size: 3.5, delay: 1 },
  ],
  [
    { kind: "drum", a: -9, b: 0, size: 5, spin: 1.3 },
    { kind: "slide", a: 0, b: 0, size: 3.2, move: { b: 3.4, period: 4.4 } },
    { kind: "drum", a: 9, b: 0, size: 5, spin: -1.7 },
  ],
  [
    { kind: "crumble", a: -12.3, b: 0, size: 3.2, delay: 0.9 },
    { kind: "slide", a: -7.2, b: 0, size: 3.2, move: { up: 1.4, period: 3.6 } },
    { kind: "drum", a: -0.8, b: 0, size: 3.9, spin: 2 },
    { kind: "crumble", a: 5.8, b: 2, size: 3.1, delay: 0.8 },
    { kind: "slide", a: 11, b: 0, size: 3.2, move: { b: 3, period: 3.8 } },
  ],
];

/** Steps up to the second station of each level, in slice coordinates. */
const CLIMBS: Piece[][] = [
  [
    { kind: "solid", a: -12.6, b: 88, size: 4.2, h: 1.3 },
    { kind: "solid", a: -7.6, b: 86, size: 4.2, h: 2.6 },
    { kind: "solid", a: -2.6, b: 84, size: 4.2, h: 3.9 },
  ],
  [
    { kind: "solid", a: -14.5, b: 110, size: 3.8, h: 1.4 },
    { kind: "slide", a: -9.6, b: 113, size: 3.8, h: 2.7, move: { b: 3.4, period: 5 } },
    { kind: "solid", a: -4.8, b: 112.5, size: 3.8, h: 4 },
    { kind: "lift", a: 0.1, b: 115, size: 3.6, h: 4, move: { up: 3.5, period: 6 } },
  ],
  [
    { kind: "solid", a: -16.5, b: 95, size: 3.8, h: 1.5 },
    { kind: "crumble", a: -12, b: 97, size: 3.6, h: 3, delay: 1.2 },
    { kind: "crumble", a: -7.6, b: 94, size: 3.6, h: 4.4, delay: 1.2 },
  ],
  [
    { kind: "solid", a: -17, b: 108, size: 4, h: 1.6 },
    { kind: "slide", a: -12, b: 110.5, size: 3.8, h: 3, move: { b: 3.2, period: 4.4 } },
    { kind: "drum", a: -5.4, b: 112.4, size: 4.2, h: 4.4, spin: 1.5 },
    { kind: "lift", a: -0.2, b: 118.7, size: 3.4, h: 4.9, move: { up: 5.5, period: 7 } },
  ],
  [],
];

/** Side and top colours of the tiles in each theme. */
const TILES: [number, number][] = [
  [0xb8742d, 0xf0b765],
  [0xe8731a, 0xffb347],
  [0x4b2917, 0x8a5637],
  [0xc93d78, 0xff9fc2],
  [0x2b2932, 0x6a6474],
];
const BAR_COLORS = [0xe13b2b, 0xe13b2b, 0xe13b2b, 0xffc81f, 0xff7a1f];

/** Draws a tile whose walking surface is at y. Crumbling ones are visibly split in three. */
function drawTile(b: BlockBuilder, theme: number, x: number, y: number, z: number, size: number, yaw: number, split = false) {
  const [side, top] = TILES[theme];
  if (split) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const i of [-1, 0, 1]) {
      const off = (i * size) / 3;
      b.box(x + off * c, y - 0.55, z - off * s, size / 3 - 0.16, 0.4, size, side, { yaw });
      b.box(x + off * c, y - 0.2, z - off * s, size / 3 - 0.1, 0.2, size, top, { yaw, studs: true });
    }
    return;
  }
  b.box(x, y - 0.75, z, size - 0.3, 0.55, size - 0.3, side, { yaw });
  b.box(x, y - 0.25, z, size, 0.25, size, top, { yaw, studs: true });
}

const PIXELS: Record<string, string[]> = {
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
};
const LETTER_COLORS = [0x0f73d4, 0xe13b2b, 0xffc81f, 0x23a455, 0x0f73d4, 0, 0xe13b2b];

/** Everything players jump on, dodge or pass through between questions. */
export class Course {
  readonly group = new THREE.Group();
  readonly sweepers: Sweeper[] = [];
  readonly hazards: Collider[] = [];
  readonly gates: Gate[] = [];
  readonly boosts: Boost[] = [];
  private moving: Moving[] = [];
  private bridges: Helper[] = [];
  private lifts: Helper[] = [];

  constructor(
    private statics: BlockBuilder,
    private glow: BlockBuilder,
    private physics: Physics,
    private brick: THREE.Material,
  ) {
    CROSSINGS.forEach((pieces, k) => {
      const zone = Zone.crossing(k, statics, physics);
      const rise = (SLICE_Y[k + 1] - SLICE_Y[k]) / (HALF_GAP * 2);
      for (const piece of pieces) this.addPiece(zone, k, { ...piece, h: SLICE_Y[k] + 0.1 + (piece.a + HALF_GAP) * rise });
      this.addBridge(k, rise);
      this.addGate(k);
    });
    CLIMBS.forEach((pieces, level) => {
      const zone = Zone.slice(level + 1, statics, physics);
      for (const piece of pieces) this.addPiece(zone, level, piece);
    });
    this.addMarshmallow();
    this.addVolcano();
    this.addHelperLifts();
    this.addBoosts();
  }

  private own(mesh: THREE.Object3D): THREE.Object3D {
    this.group.add(mesh);
    return mesh;
  }

  private addPiece(zone: Zone, theme: number, piece: Piece) {
    const { a, b, size, h = 0, move } = piece;
    const [x, z] = zone.at(a, b);
    const y = zone.y + h;
    const { yaw } = zone.frame;

    if (piece.kind === "drum") {
      const [side, top] = TILES[theme];
      this.statics.tube(x, y - 1.1, z, size - 0.2, size - 0.8, 0.9, side, { sides: 28 });
      this.statics.tube(x, y - 0.25, z, size, size, 0.25, top, { sides: 28, studs: true });
      this.physics.add(roundCollider(x, y - 1.1, z, size, 1.1));
      // The bar stops short of the rim: a safe ring to land on and wait for the right moment.
      this.addSweeper(x, y, z, size - 1.2, piece.spin!, BAR_COLORS[theme]);
      return;
    }
    if (piece.kind === "solid") {
      drawTile(this.statics, theme, x, y, z, size, yaw);
      // Steps on land stand on a pillar, steps over water float.
      if (zone.y > 0) this.statics.box(x, zone.y, z, size * 0.72, Math.max(0.05, h - 0.7), size * 0.72, TILES[theme][0], { yaw });
      this.physics.add(boxCollider(x, zone.y > 0 ? zone.y : y - 0.8, z, size, zone.y > 0 ? h : 0.8, size, yaw));
      return;
    }

    const builder = new BlockBuilder();
    drawTile(builder, theme, 0, 0, 0, size, yaw, piece.kind === "crumble");
    const mesh = this.own(builder.mesh(this.brick));
    mesh.position.set(x, y, z);
    const collider = this.physics.add(boxCollider(x, y - 0.7, z, size, 0.7, size, yaw), true);
    if (piece.kind === "crumble") this.moving.push(new CrumblingTile(mesh, collider, piece.delay ?? 1));
    else if (move) {
      const travel: [number, number, number] = [
        zone.frame.ax * (move.a ?? 0) + zone.frame.bx * (move.b ?? 0),
        move.up ?? 0,
        zone.frame.az * (move.a ?? 0) + zone.frame.bz * (move.b ?? 0),
      ];
      this.moving.push(new Platform(mesh, collider, [x, y, z], travel, move.period, move.phase ?? 0, piece.kind === "lift"));
    }
  }

  private addSweeper(x: number, y: number, z: number, half: number, speed: number, color: number) {
    this.statics.tube(x, y, z, 0.32, 0.42, 1.05, INK, { sides: 12 });
    this.physics.add(roundCollider(x, y, z, 0.4, 1.05));
    const builder = new BlockBuilder();
    builder.box(0, 0.36, 0, half * 2, 0.42, 0.42, color);
    for (const end of [-1, 1]) {
      builder.box(end * half * 0.62, 0.35, 0, half * 0.2, 0.44, 0.44, "#ffffff");
      builder.box(end * (half - 0.2), 0.3, 0, 0.4, 0.54, 0.54, INK);
    }
    const mesh = this.own(builder.mesh(this.brick));
    mesh.position.set(x, y, z);
    const sweeper = new Sweeper(mesh, x, y, z, half, speed);
    this.sweepers.push(sweeper);
    this.moving.push(sweeper);
  }

  /* ---------- Gates ---------- */

  private addGate(k: number) {
    const zone = new Zone(crossFrames[k], SLICE_Y[k], this.statics, this.physics);
    const line = -HALF_GAP - 2.6;
    const half = k === 0 ? 12 : 5.6;

    for (const side of [-1, 1]) {
      zone.box(line, side * half, 0, 1.4, k === 0 ? 6.4 : 6.6, 1.4, k === 0 ? 0x0f73d4 : 0xffffff, { solid: true });
      zone.box(line, side * half, 0, 1.7, 0.7, 1.7, INK);
      // Fence, so the only way across is through the gate.
      const from = half + 0.7;
      const length = 17.5 - from;
      const middle = side * (from + length / 2);
      for (const h of [0.55, 1.15]) zone.box(line, middle, h, 0.16, 0.2, length, 0xffffff);
      for (let b = from + 1; b < 17.5; b += 2) zone.box(line, side * b, 0, 0.3, 1.6, 0.3, 0xe7edf2);
      zone.wall(line, middle, 0, 0.5, 9, length);
    }

    // Glowing pads mark the save points on both shores.
    const far = new Zone(crossFrames[k], SLICE_Y[k + 1], this.glow, this.physics);
    new Zone(crossFrames[k], SLICE_Y[k], this.glow, this.physics).box(-HALF_GAP - 1, 0, 0.02, 1.2, 0.06, 7, 0x3ddc84);
    far.box(HALF_GAP + 1.2, 0, 0.02, 1.2, 0.06, 7, 0x3ddc84);

    if (k === 0) {
      zone.box(line, 0, 6.4, 1.5, 0.8, 26.4, 0x0b56a0, { solid: true });
      this.addLetters(zone, line, 7.2);
      return;
    }

    zone.box(line, 0, 6.6, 1.2, 0.5, 12.8, INK, { solid: true });
    const level = LEVELS[k];
    const [x, z] = zone.at(line, 0);
    const yaw = zone.face(-1, 0);
    for (const turn of [0, Math.PI]) {
      const { canvas, g } = createCanvas(1024, 192);
      g.fillStyle = level.color;
      g.fillRect(0, 0, 1024, 192);
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `96px ${DISPLAY_FONT}`;
      g.fillText(`Level ${k + 1}: ${level.name}`, 512, 100, 960);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 2.18), new THREE.MeshBasicMaterial({ map: canvasTexture(canvas) }));
      sign.position.set(x + Math.sin(yaw + turn) * 0.32, zone.y + 8.2, z + Math.cos(yaw + turn) * 0.32);
      sign.rotation.y = yaw + turn;
      this.own(sign);
    }
    zone.box(line, 0, 7.1, 0.5, 2.3, 11.8, INK);

    const { canvas, g } = createCanvas(1024, 320);
    for (let i = -4; i < 14; i++) {
      g.fillStyle = i % 2 ? "#ffffff" : "#e13b2b";
      g.beginPath();
      g.moveTo(i * 96, 320);
      g.lineTo(i * 96 + 96, 320);
      g.lineTo(i * 96 + 256, 0);
      g.lineTo(i * 96 + 160, 0);
      g.fill();
    }
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(120, 90, 784, 140, 24);
    g.fill();
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `66px ${DISPLAY_FONT}`;
    g.fillText(`Selesaikan Level ${k} dulu`, 512, 164, 740);
    const face = new THREE.MeshLambertMaterial({ map: canvasTexture(canvas) });
    const edge = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(9.8, 3.4, 0.5).translate(0, 1.7, 0), [edge, edge, edge, edge, face, face]);
    barrier.position.set(x, zone.y, z);
    barrier.rotation.y = yaw;
    barrier.castShadow = true;
    this.own(barrier);
    const gate = new Gate(barrier, zone.wall(line, 0, 0, 0.7, 9, 10));
    this.gates[k] = gate;
    this.moving.push(gate);
  }

  private addLetters(zone: Zone, a: number, h: number) {
    const pixel = 0.56;
    const step = 5 * pixel + 0.62;
    [..."SIMPECA"].forEach((letter, i) => {
      // Players approach along +a, so their left-hand side is +b.
      const left = 3 * step + 2.5 * pixel - i * step;
      if (letter === "C") {
        const [x, z] = zone.at(a, left - 2.5 * pixel);
        const turn = { yaw: zone.face(-1, 0), pitch: Math.PI / 2 };
        const y = zone.y + h + 3.5 * pixel;
        const gap = Math.PI / 6;
        this.statics.put(pieSlice(2.05, 0.9, gap, TAU - gap), x - zone.frame.ax * -0.45, y, z - zone.frame.az * -0.45, [1, 1, 1], 0xc87a2a, turn);
        this.statics.put(pieSlice(1.72, 0.12, gap, TAU - gap), x - zone.frame.ax * 0.45, y, z - zone.frame.az * 0.45, [1, 1, 1], 0xffc845, turn);
        for (const [angle, r] of [[1.2, 1.1], [2.4, 0.75], [3.5, 1.2], [4.6, 1], [5.3, 0.6]]) {
          const [px, pz] = zone.at(a - 0.55, left - 2.5 * pixel - Math.cos(angle) * r);
          this.statics.tube(px, y - Math.sin(angle) * r, pz, 0.3, 0.3, 0.08, 0xcf3a2c, turn);
        }
        return;
      }
      PIXELS[letter].forEach((row, y) => {
        [...row].forEach((on, x) => {
          if (on === "1") zone.box(a, left - (x + 0.5) * pixel, h + (6 - y) * pixel, 0.9, pixel, pixel, LETTER_COLORS[i]);
        });
      });
    });
  }

  /* ---------- Special climbs ---------- */

  private addMarshmallow() {
    const zone = Zone.slice(3, this.statics, this.physics);
    zone.tube(-3.2, 92, 0, 1.2, 1.4, 3.7, 0xf5e6d8);
    zone.tube(-3.2, 92, 3.7, 1.75, 1.75, 0.9, 0xff9fc2);
    const [x, z] = zone.at(-3.2, 92);
    this.physics.add(roundCollider(x, zone.y, z, 1.75, 4.6)).bounce = 18.5;
  }

  private addVolcano() {
    const zone = Zone.slice(5, this.statics, this.physics);
    const { t, r, layers } = VOLCANO;
    const around = (degrees: number, radius: number): Point => {
      const angle = (degrees * Math.PI) / 180;
      return [t + Math.cos(angle) * radius, r + Math.sin(angle) * radius];
    };
    const turned = (degrees: number) => {
      const angle = (degrees * Math.PI) / 180;
      return zone.face(Math.cos(angle), Math.sin(angle)) - zone.frame.yaw;
    };

    layers.forEach((layer, i) => {
      const from = i === 0 ? 0 : layers[i - 1].top;
      const shade = [0x3b3742, 0x443f4c, 0x4d4756, 0x565060, 0x605969][i];
      zone.tube(t, r, from, layer.radius, layer.radius + 0.7, layer.top - from, shade, { sides: 28, studs: true });
      const [x, z] = zone.at(t, r);
      const body = this.physics.add(roundCollider(x, zone.y + from - 0.4, z, layer.radius, layer.top - from + 0.4));
      body.camera = true;
    });

    // One lava stream crosses every ledge of the climb, always with room to land before and after it.
    const hot = new Zone(zone.frame, zone.y, this.glow, this.physics);
    for (const degrees of [212, 262, 328, 398]) {
      const yaw = turned(degrees);
      layers.forEach((layer, i) => {
        const from = i === 0 ? 0 : layers[i - 1].top;
        const inner = layers[i + 1]?.radius ?? layer.radius - 1.2;
        const [wa, wb] = around(degrees, layer.radius + 0.28);
        hot.box(wa, wb, from, 2, layer.top - from + 0.1, 1.1, 0xff5a1f, { yaw });
        const [la, lb] = around(degrees, (layer.radius + inner) / 2);
        hot.box(la, lb, layer.top, 2, 0.12, layer.radius - inner + 0.6, i % 2 ? 0xff7a26 : 0xff5a1f, { yaw });
        if (i < layers.length - 1) {
          const [x, z] = zone.at(la, lb);
          this.hazards.push(boxCollider(x, zone.y + layer.top - 0.1, z, 1.6, 0.4, layer.radius - inner + 0.6, zone.frame.yaw + yaw));
        }
      });
      const [pa, pb] = around(degrees, layers[0].radius + 1.8);
      hot.tube(pa, pb, 0.02, 2.1, 2.1, 0.08, 0xff7a26, { sides: 18 });
      const [x, z] = zone.at(pa, pb);
      this.hazards.push(roundCollider(x, zone.y - 0.1, z, 1.8, 0.4));
    }

    const steps: [degrees: number, radius: number, h: number, crumble: boolean][] = [
      [184, 26.9, 1.4, false],
      [236, 22.9, 4.2, false],
      [291, 19.3, 7, true],
      [351, 15.7, 9.8, true],
      [418, 12.5, 12.6, false],
    ];
    for (const [degrees, radius, h, crumble] of steps) {
      const [a, b] = around(degrees, radius);
      this.addPiece(zone, 4, { kind: crumble ? "crumble" : "solid", a, b, size: 2.7, h, delay: 1.1 });
    }

    for (const [degrees, ledge, speed] of [[310, 2, 2.2], [374, 3, -2.4]]) {
      const radius = (layers[ledge].radius + layers[ledge + 1].radius) / 2;
      const [x, z] = zone.at(...around(degrees, radius));
      this.addSweeper(x, zone.y + layers[ledge].top, z, 1.55, speed, 0xff7a1f);
    }
  }

  /* ---------- Help for players who are stuck ---------- */

  private addBridge(k: number, rise: number) {
    const builder = new BlockBuilder();
    const colliders: Collider[] = [];
    const steps = 18;
    const length = (HALF_GAP * 2 + 1) / steps;
    for (let i = 0; i < steps; i++) {
      const a = -HALF_GAP - 0.5 + (i + 0.5) * length;
      const [x, z] = place(crossFrames[k], a, -7.6);
      const y = SLICE_Y[k] + (a + HALF_GAP) * rise;
      builder.box(x, y - 0.3, z, length - 0.1, 0.35, 3, i % 2 ? 0xffffff : 0x3ddc84, { yaw: crossFrames[k].yaw, studs: true });
      colliders.push(this.physics.add(boxCollider(x, y - 0.3, z, length + 0.1, 0.35, 3, crossFrames[k].yaw)));
    }
    this.bridges[k] = new Helper(this.own(builder.mesh(this.brick)), colliders);
  }

  private addHelperLifts() {
    SLOTS.forEach((slots, level) => {
      const { t, r, h } = slots[1];
      const frame = sliceFrames[level + 1];
      const y = SLICE_Y[level + 1];
      const volcano = level === 4;
      const near = volcano ? r - 13.1 : r - 10.2;
      const start = volcano ? r - 30 : near;
      const [x0, z0] = place(frame, t, start);
      const [x1, z1] = place(frame, t, near);
      const builder = new BlockBuilder();
      builder.box(0, -0.35, 0, 3.4, 0.35, 3.4, 0x3ddc84, { yaw: frame.yaw, studs: true });
      const mesh = this.own(builder.mesh(this.brick));
      const collider = this.physics.add(boxCollider(x0, y, z0, 3.4, 0.35, 3.4, frame.yaw), true);
      this.moving.push(new Platform(mesh, collider, [x0, y + 0.36, z0], [x1 - x0, h - 0.3, z1 - z0], volcano ? 12 : 8, 0, true));
      this.lifts[level] = new Helper(mesh, [collider]);
    });
  }

  private addBoosts() {
    const spots: [slice: number, t: number, r: number][] = [
      [0, 18, 97],
      [1, -27, 109],
      [1, 21, 97],
      [2, -17, 92],
      [2, 30, 107],
      [3, -33, 114],
      [3, 21, 103],
      [4, -16, 91],
      [4, 28, 105],
      [5, -36, 110],
    ];
    const bolt = new THREE.Shape([[0.1, 0.75], [-0.42, -0.08], [-0.08, -0.08], [-0.2, -0.75], [0.42, 0.16], [0.06, 0.16], [0.28, 0.75]].map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(bolt, { depth: 0.22, bevelEnabled: false }).translate(0, 0, -0.11);
    const material = new THREE.MeshBasicMaterial({ color: 0xffd21f });
    for (const [slice, t, r] of spots) {
      const [x, z] = place(sliceFrames[slice], t, r);
      const mesh = this.own(new THREE.Mesh(geometry, material));
      mesh.position.set(x, SLICE_Y[slice] + 1, z);
      const boost = new Boost(mesh, x, SLICE_Y[slice], z);
      this.boosts.push(boost);
      this.moving.push(boost);
      this.glow.tube(x, SLICE_Y[slice] + 0.08, z, 0.9, 0.9, 0.04, 0xffe27a, { sides: 20 });
    }
  }

  /** Returns true the first time the bridge appears. */
  showBridge(k: number): boolean {
    if (!this.bridges[k] || this.bridges[k].visible) return false;
    return (this.bridges[k].visible = true);
  }

  showLift(level: number): boolean {
    if (!this.lifts[level] || this.lifts[level].visible) return false;
    return (this.lifts[level].visible = true);
  }

  reset() {
    for (const helper of [...this.bridges, ...this.lifts]) helper.visible = false;
    for (const gate of this.gates) if (gate) gate.open = false;
  }

  step(t: number, dt: number) {
    for (const item of this.moving) item.step(t, dt);
  }

  draw(dt: number) {
    for (const item of this.moving) item.draw(dt);
  }
}
