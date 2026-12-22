import * as THREE from "three";
import { BlockBuilder, pieSlice } from "./builder";
import { canvasTexture, createCanvas, DISPLAY_FONT } from "./labels";
import {
  CENTER_R,
  CENTER_Y,
  CROSS_R,
  crossFrames,
  entrySpots,
  exitSpots,
  HALF_GAP,
  place,
  R_IN,
  R_OUT,
  SLICE_COLORS,
  SLICE_Y,
  SLICES,
  sliceFrames,
  sliceOutline,
  SLOTS,
  SPAWN,
  toLocal,
  VOLCANO,
  type Point,
} from "./layout";
import { boxCollider, roundCollider, type Collider, type Physics } from "./physics";
import { Zone } from "./zone";

const TAU = Math.PI * 2;

/** Rim layer, soil, crust and path colours of each slice. */
const THEMES = [
  { rim: 0x5cae45, soil: 0xc49a6c, crust: 0xd9953f, path: 0xeadcb4 },
  { rim: 0xf4ae35, soil: 0xd9913d, crust: 0xc87a2a, path: 0xfff0c4 },
  { rim: 0x35904b, soil: 0xa8703f, crust: 0xff9a2e, path: 0xf6dfb0 },
  { rim: 0xfff0dc, soil: 0x5b321d, crust: 0xe6b36a, path: 0xf3d9b8 },
  { rim: 0xffffff, soil: 0xd96a99, crust: 0x8f7be0, path: 0xfff3f8 },
  { rim: 0x36323d, soil: 0x28252e, crust: 0x6a3a2c, path: 0x8b8494 },
];

/** Repeatable random numbers, so every player gets the same island. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function distanceToSegment(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const k = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k);
}

/** Main route through each slice: entry, first station, climb, exit. */
const PATHS: Point[][] = Array.from({ length: SLICES }, (_, i) => {
  const local = (spot: { x: number; z: number }) => toLocal(sliceFrames[i], spot.x, spot.z);
  if (i === 0) return [[SPAWN.t - 6, SPAWN.r], [SPAWN.t + 14, SPAWN.r], local(exitSpots[0])];
  const [first, second] = SLOTS[i - 1];
  const front: Point = [first.t + first.face[0] * 8.5, first.r + first.face[1] * 8.5];
  const path: Point[] = [local(entrySpots[i - 1]), front, second.climb!];
  if (i < SLICES - 1) path.push([second.t + 2, second.r + (second.r > CROSS_R[i] * 0.95 ? -13 : 13)], local(exitSpots[i]));
  return path;
});

class Scenery {
  readonly zone: Zone;
  private taken: [number, number, number][] = [];
  private rand: () => number;

  constructor(
    readonly slice: number,
    builder: BlockBuilder,
    physics: Physics,
  ) {
    this.zone = Zone.slice(slice, builder, physics);
    this.rand = random(slice * 977 + 31);
    for (const slot of SLOTS[slice - 1] ?? []) this.taken.push([slot.t, slot.r, slot.h ? 13 : 11.5]);
    if (slice > 0) this.taken.push([-8, SLOTS[slice - 1][1].climb![1], 13]);
    for (const k of [slice - 1, slice]) {
      if (k < 0 || k >= crossFrames.length) continue;
      const [t, r] = toLocal(sliceFrames[slice], ...place(crossFrames[k], k === slice ? -HALF_GAP - 4 : HALF_GAP + 4, 0));
      this.taken.push([t, r, 14]);
    }
  }

  reserve(t: number, r: number, radius: number) {
    this.taken.push([t, r, radius]);
  }

  free(t: number, r: number, radius: number): boolean {
    const reach = Math.hypot(t, r);
    const half = r * Math.tan(Math.PI / 6) - HALF_GAP / Math.cos(Math.PI / 6);
    if (reach > R_OUT - 6 - radius || reach < R_IN + 2 + radius || Math.abs(t) > half - radius - 1) return false;
    if (this.taken.some(([a, b, size]) => Math.hypot(t - a, r - b) < size + radius)) return false;
    const path = PATHS[this.slice];
    return !path.some((point, i) => i > 0 && distanceToSegment([t, r], path[i - 1], point) < radius + 2.6);
  }

  /** Drops up to `count` props where there is room. */
  scatter(count: number, radius: number, draw: (t: number, r: number, rand: () => number) => void) {
    for (let tries = 0, done = 0; tries < count * 14 && done < count; tries++) {
      const t = (this.rand() - 0.5) * 130;
      const r = R_IN + this.rand() * (R_OUT - R_IN);
      if (!this.free(t, r, radius)) continue;
      this.reserve(t, r, radius);
      draw(t, r, this.rand);
      done++;
    }
  }
}

/* ---------- Props ---------- */

function noCamera(c: Collider | null) {
  if (c) c.camera = false;
}

function tree(z: Zone, t: number, r: number, size: number, leaves: number[], yaw: number) {
  z.box(t, r, 0, 0.7 * size, 2.3 * size, 0.7 * size, 0x8a5a33, { yaw });
  z.box(t, r, 1.9 * size, 3.3 * size, 1.5 * size, 3.3 * size, leaves[0], { yaw, studs: true });
  z.box(t, r, 3.4 * size, 2.5 * size, 1.2 * size, 2.5 * size, leaves[1], { yaw: yaw + 0.5, studs: true });
  z.box(t, r, 4.6 * size, 1.4 * size, 0.9 * size, 1.4 * size, leaves[0], { yaw, studs: true });
  const [x, zz] = z.at(t, r);
  z.physics.add(roundCollider(x, z.y, zz, 0.5 * size, 5 * size)).camera = false;
}

function orangeTree(z: Zone, t: number, r: number, rand: () => number) {
  z.tube(t, r, 0, 0.32, 0.45, 2.2, 0x8a5a33, { sides: 8 });
  z.ball(t, r, 3.5, 2.1, 1.9, 2.1, rand() > 0.5 ? 0x2f8f45 : 0x38a04f);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * TAU + rand();
    const height = 2.6 + rand() * 1.9;
    const out = Math.sqrt(Math.max(0, 1 - ((height - 3.5) / 1.9) ** 2)) * 2.1;
    z.ball(t + Math.cos(angle) * out, r + Math.sin(angle) * out, height, 0.34, 0.34, 0.34, 0xff8c1a);
  }
  const [x, zz] = z.at(t, r);
  z.physics.add(roundCollider(x, z.y, zz, 0.45, 4)).camera = false;
}

function house(z: Zone, t: number, r: number, w: number, d: number, h: number, wall: number, roof: number, band: number) {
  z.box(t, r, 0, w, h, d, wall, { solid: true });
  z.box(t, r, 0, w + 0.14, h * 0.26, d + 0.14, band);
  z.roof(t, r, h, w + 1.4, d * 0.46, d + 1.6, roof);
  const front = r - d / 2 - 0.06;
  z.box(t, front, 0, 1.7, 2.7, 0.2, 0x7a4a26);
  z.box(t + 0.5, front - 0.1, 1.25, 0.16, 0.16, 0.12, 0xffc81f);
  for (let a = 3; a < w / 2 - 0.8; a += 3) {
    for (const side of [-1, 1]) {
      z.box(t + side * a, front, h * 0.4, 1.7, 1.5, 0.16, 0xffffff);
      z.box(t + side * a, front - 0.06, h * 0.4 + 0.15, 1.4, 1.2, 0.14, 0x6fc3ea);
    }
  }
}

function crate(z: Zone, t: number, r: number, h: number, size: number, yaw: number) {
  z.box(t, r, h, size * 0.94, size, size * 0.94, 0xd9a45b, { yaw, solid: true });
  for (const y of [0, size * 0.42, size * 0.84]) z.box(t, r, h + y, size, size * 0.16, size, 0xb27c38, { yaw });
}

function gift(z: Zone, t: number, r: number, size: number, box: number, ribbon: number, yaw: number) {
  noCamera(z.box(t, r, 0, size, size * 0.8, size, box, { yaw, solid: true }));
  z.box(t, r, size * 0.72, size * 1.08, size * 0.16, size * 1.08, box, { yaw });
  z.box(t, r, 0, size * 1.1, size * 0.9, size * 0.2, ribbon, { yaw });
  z.box(t, r, 0, size * 0.2, size * 0.9, size * 1.1, ribbon, { yaw });
  for (const side of [-1, 1]) z.ball(t + side * size * 0.17, r, size * 0.98, size * 0.17, size * 0.13, size * 0.1, ribbon);
}

function mushroom(z: Zone, t: number, r: number, size: number) {
  z.tube(t, r, 0, 0.35 * size, 0.45 * size, 1.1 * size, 0xfff3dd, { sides: 12 });
  z.ball(t, r, 1.15 * size, 1.05 * size, 0.65 * size, 1.05 * size, 0xc9a17a);
}

function lollipop(z: Zone, t: number, r: number, color: number, yaw: number, size: number) {
  z.tube(t, r, 0, 0.13, 0.13, 2.6 * size, 0xffffff, { sides: 8 });
  const [x, zz] = z.at(t, r);
  const turn = { yaw: z.frame.yaw + yaw, pitch: Math.PI / 2 };
  const nx = Math.sin(turn.yaw);
  const nz = Math.cos(turn.yaw);
  [[1.25, 0.4, color], [0.85, 0.46, 0xffffff], [0.45, 0.52, color]].forEach(([radius, depth, shade]) => {
    z.builder.tube(x - (nx * depth) / 2, z.y + 3.6 * size, zz - (nz * depth) / 2, radius * size, radius * size, depth, shade, { ...turn, sides: 22 });
  });
}

function sign(group: THREE.Group, z: Zone, t: number, r: number, h: number, width: number, text: string, fill: string) {
  const { canvas, g } = createCanvas(1024, 160);
  g.fillStyle = fill;
  g.fillRect(0, 0, 1024, 160);
  g.fillStyle = "#ffffff";
  g.font = `92px ${DISPLAY_FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 512, 86, 960);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 0.156), new THREE.MeshBasicMaterial({ map: canvasTexture(canvas) }));
  const [x, zz] = z.at(t, r);
  board.position.set(x, z.y + h, zz);
  board.rotation.y = z.face(0, -1);
  group.add(board);
}

/* ---------- Slices ---------- */

function buildGround(b: BlockBuilder, physics: Physics) {
  for (let i = 0; i < SLICES; i++) {
    const theme = THEMES[i];
    const top = SLICE_Y[i];
    b.slab(sliceOutline(i), top, [{ depth: 0.9, color: theme.rim }, { depth: top + 4, color: theme.soil }], SLICE_COLORS[i]);

    // A bread crust around the rim turns the whole world into one big pizza.
    const reach = Math.PI / 6 - Math.asin(HALF_GAP / R_OUT) - 0.02;
    const pieces = 21;
    for (let n = 0; n < pieces; n++) {
      const angle = -reach + ((n + 0.5) * reach * 2) / pieces;
      const f = sliceFrames[i];
      const [x, z] = place(f, Math.sin(angle) * (R_OUT - 1.9), Math.cos(angle) * (R_OUT - 1.9));
      const length = (reach * 2 * R_OUT) / pieces;
      const yaw = Math.atan2(x, z);
      const high = 1.5 + (n % 3) * 0.16;
      b.ball(x, top + 0.3, z, 0.1, 0.1, 0.1, theme.crust);
      b.tube(x - Math.cos(yaw) * (length / 2), top + 0.35, z + Math.sin(yaw) * (length / 2), 1.75, 1.75, length - 0.12, theme.crust, { yaw, roll: -Math.PI / 2, sides: 12 });
      physics.add(boxCollider(x, top, z, length, high, 3, yaw)).camera = false;
    }

    const zone = Zone.slice(i, b, physics);
    PATHS[i].forEach((point, n) => {
      zone.tube(point[0], point[1], 0, 1.8, 1.8, 0.07, theme.path, { sides: 20, studs: true });
      if (n === 0) return;
      const [t0, r0] = PATHS[i][n - 1];
      const [t1, r1] = point;
      zone.box((t0 + t1) / 2, (r0 + r1) / 2, 0, Math.hypot(t1 - t0, r1 - r0), 0.06, 3.6, theme.path, { yaw: Math.atan2(r1 - r0, t1 - t0), studs: true });
    });
  }
}

function buildSchool(b: BlockBuilder, physics: Physics, group: THREE.Group) {
  const s = new Scenery(0, b, physics);
  const z = s.zone;
  house(z, -16, 126, 27, 10, 6, 0xfff5dc, 0xd9542f, 0xc2261c);
  s.reserve(-16, 124, 18);
  // Keep the menu camera and the starting point clear.
  s.reserve(3, 101, 11);
  s.reserve(12, 86, 7);
  sign(group, z, -16, 120.7, 4.95, 9.5, "Sekolah SIMPECA", "#c2261c");

  z.tube(4, 113, 0, 1.3, 1.5, 0.4, 0xe7edf2, { solid: true });
  z.tube(4, 113, 0.4, 0.1, 0.12, 9.4, 0xf4f6f8, { sides: 8 });
  z.ball(4, 113, 9.9, 0.22, 0.22, 0.22, 0xffc81f);
  s.reserve(4, 113, 4);

  // Engklek squares painted on the yard.
  [[0, 0], [1, 0], [2, -0.6], [2, 0.6], [3, 0], [4, -0.6], [4, 0.6], [5, 0]].forEach(([row, side], i) => {
    z.box(17 + side * 1.25, 106 + row * 1.25, 0.01, 1.14, 0.05, 1.14, i % 2 ? 0xffffff : 0xffc81f);
  });
  s.reserve(17, 109, 5);

  for (const [t, r, color] of [[21, 82, 0x0f73d4], [26, 88, 0xe13b2b]]) {
    z.tube(t, r, 0, 1.9, 2, 0.45, color, { sides: 24 });
    z.tube(t, r, 0.45, 1.6, 1.6, 0.06, 0x1b2436, { sides: 24 });
    const [x, zz] = z.at(t, r);
    physics.add(roundCollider(x, z.y, zz, 1.8, 0.5)).bounce = 20;
    s.reserve(t, r, 4);
  }
  for (const t of [-24, -14, -4]) {
    noCamera(z.box(t, 88, 0, 3.4, 0.7, 1, 0xb27c38, { solid: true }));
    z.box(t, 87.4, 0.7, 3.4, 0.9, 0.24, 0xd9a45b);
    s.reserve(t, 88, 3);
  }
  s.scatter(26, 2.2, (t, r, rand) => tree(z, t, r, 0.85 + rand() * 0.5, [0x3f9f45, 0x55b955], rand() * 3));
  s.scatter(46, 0.7, (t, r, rand) => {
    z.box(t, r, 0, 0.1, 0.55, 0.1, 0x3f9f45);
    z.box(t, r, 0.5, 0.42, 0.24, 0.42, [0xffffff, 0xffc81f, 0xff7aa8, 0xe13b2b][Math.floor(rand() * 4)], { yaw: rand() * 3 });
  });
}

function buildPizzaVillage(b: BlockBuilder, physics: Physics, glow: BlockBuilder) {
  const s = new Scenery(1, b, physics);
  const z = s.zone;
  const [plaza, tower] = SLOTS[0];

  z.tube(plaza.t, plaza.r, 0, 11.2, 11.4, 0.42, 0xc87a2a, { sides: 40, solid: true });
  z.tube(plaza.t, plaza.r, 0.42, 10.2, 10.2, 0.05, 0xf0a030, { sides: 40, studs: true });
  for (let i = 0; i < 12; i++) z.tube(plaza.t + Math.cos(i * 0.524) * 9, plaza.r + Math.sin(i * 0.524) * 9, 0.46, 0.8, 0.8, 0.06, 0xcf3a2c, { sides: 16 });

  // The tower is a stack of delivery boxes.
  for (let i = 0; i < 4; i++) {
    const wide = 16.6 - (i % 2) * 0.5;
    z.box(tower.t, tower.r, i * 1.3, wide, 1.22, wide, i % 2 ? 0xffffff : 0xe13b2b, { studs: i === 3 });
    z.box(tower.t, tower.r, i * 1.3 + 0.55, wide + 0.1, 0.1, wide + 0.1, 0xb8742d);
  }
  z.box(tower.t, tower.r, 5.1, 16.2, 0.1, 16.2, 0xfff5dc, { studs: true });
  const [x, zz] = z.at(tower.t, tower.r);
  physics.add(boxCollider(x, z.y, zz, 16.2, 5.2, 16.2, z.frame.yaw));

  z.tube(4, 137, 0, 6, 6.3, 1.4, 0x9c4a33, { sides: 24, solid: true });
  z.ball(4, 137, 1.4, 5.4, 4.8, 5.4, 0xc8684a);
  z.box(4, 131.6, 1.4, 3.6, 2.4, 1.6, 0x9c4a33);
  z.box(4, 130.75, 1.5, 2.6, 1.9, 0.2, 0x2b1a16);
  new Zone(z.frame, z.y, glow, physics).box(4, 130.62, 1.5, 2.2, 0.8, 0.1, 0xff8a1f);
  z.box(4, 140, 4.6, 1.7, 3.6, 1.7, 0x9c4a33);
  const [ox, oz] = z.at(4, 137);
  physics.add(roundCollider(ox, z.y, oz, 5.2, 6));
  s.reserve(4, 137, 9);

  for (const [t, r, wall, roof] of [[45, 130, 0xfff5dc, 0xe13b2b], [-46, 124, 0xffe3c2, 0x3c9a45], [24, 141, 0xffffff, 0x0f73d4]]) {
    if (!s.free(t, r, 6)) continue;
    house(z, t, r, 9, 7, 4.2, wall, roof, 0xb8742d);
    s.reserve(t, r, 7);
  }
  s.scatter(9, 2, (t, r, rand) => {
    const size = 1 + rand() * 0.8;
    z.ball(t, r, size * 0.85, size, size * 0.88, size, 0xe13b2b);
    for (let i = 0; i < 5; i++) z.box(t + Math.cos(i * 1.257) * size * 0.3, r + Math.sin(i * 1.257) * size * 0.3, size * 1.62, size * 0.5, 0.12, size * 0.16, 0x2f8f45, { yaw: i * -1.257 });
    const [px, pz] = z.at(t, r);
    physics.add(roundCollider(px, z.y, pz, size * 0.85, size * 1.65)).camera = false;
  });
  s.scatter(10, 1.6, (t, r, rand) => mushroom(z, t, r, 1 + rand() * 0.9));
  s.scatter(9, 2.2, (t, r, rand) => {
    const angle = rand() * 6;
    const size = 2 + rand() * 1.4;
    const [px, pz] = z.at(t, r);
    b.put(pieSlice(size, size * 0.55, angle, angle + 0.9), px, z.y, pz, [1, 1, 1], 0xffb52e);
    const out = [px + Math.cos(angle + 0.45) * size * 0.62, pz + Math.sin(angle + 0.45) * size * 0.62];
    b.tube(out[0], z.y + size * 0.55, out[1], size * 0.13, size * 0.13, 0.03, 0xe0921a);
    physics.add(roundCollider(out[0], z.y, out[1], size * 0.42, size * 0.55)).camera = false;
  });
  s.scatter(30, 1, (t, r, rand) => {
    const size = 0.6 + rand() * 0.6;
    z.ball(t, r, size * 0.6, size, size * 0.8, size, 0x3c9a45);
    z.ball(t + size * 0.6, r + 0.2, size * 0.5, size * 0.7, size * 0.6, size * 0.7, 0x4fb457);
  });
}

function buildOrchard(b: BlockBuilder, physics: Physics) {
  const s = new Scenery(2, b, physics);
  const z = s.zone;
  const [plaza, tower] = SLOTS[1];

  z.tube(plaza.t, plaza.r, 0, 10.4, 10.6, 0.36, 0xff8c1a, { sides: 40, solid: true });
  z.tube(plaza.t, plaza.r, 0.36, 9.6, 9.6, 0.05, 0xffe2b0, { sides: 40 });
  for (let i = 0; i < 10; i++) {
    const [px, pz] = z.at(plaza.t, plaza.r);
    b.put(pieSlice(9, 0.05, (i / 10) * TAU + 0.05, ((i + 1) / 10) * TAU - 0.05), px, z.y + 0.41, pz, [1, 1, 1], 0xffab3d);
  }

  // Tree house on one enormous trunk.
  z.tube(tower.t, tower.r, 0, 3.4, 4.6, 6.8, 0x8a5a33, { sides: 14, solid: true });
  z.box(tower.t, tower.r, 6.8, 16.4, 0.7, 16.4, 0xc08a4a, { solid: true, studs: true });
  for (const [a, c] of [[-7, -7], [7, -7], [7, 7], [-7, 7]]) z.ball(tower.t + a * 0.8, tower.r + c * 0.8, 5.6, 3.4, 1.9, 3.4, 0x2f8f45);
  for (const [a, c] of [[7.6, -7.6], [7.6, 7.6]]) {
    z.box(tower.t + a, tower.r + c, 7.5, 0.6, 4.4, 0.6, 0x8a5a33);
    z.ball(tower.t + a, tower.r + c, 12.6, 2.6, 2, 2.6, 0x38a04f);
  }

  const [mt, mr] = [-46, 134];
  z.tube(mt, mr, 0, 2, 3, 9, 0xfff5dc, { sides: 14, solid: true });
  z.tube(mt, mr, 9, 0.1, 2.5, 2.4, 0xd9542f, { sides: 14 });
  s.reserve(mt, mr, 7);

  for (let r = 60; r < 146; r += 8.4) {
    for (let t = -54; t <= 54; t += 8.4) {
      const at: Point = [t + (Math.round(r / 8.4) % 2) * 4.2, r];
      if (s.free(at[0], at[1], 2)) {
        orangeTree(z, at[0], at[1], random(Math.round(at[0] * 91 + r * 17 + 9000)));
        s.reserve(at[0], at[1], 2);
      }
    }
  }
  s.scatter(9, 1.7, (t, r, rand) => {
    const yaw = rand() * 2;
    crate(z, t, r, 0, 1.6, yaw);
    for (let i = 0; i < 4; i++) z.ball(t + (i % 2) * 0.7 - 0.35, r + (i > 1 ? 0.7 : 0) - 0.35, 1.75, 0.36, 0.36, 0.36, 0xff8c1a);
  });
  s.scatter(40, 0.5, (t, r) => z.box(t, r, 0, 0.5, 0.34, 0.5, 0x5cc06f, { yaw: t }));
}

function buildChocolateValley(b: BlockBuilder, physics: Physics) {
  const s = new Scenery(3, b, physics);
  const z = s.zone;
  const [plaza, tower] = SLOTS[2];

  z.box(plaza.t, plaza.r, 0, 19, 0.3, 19, 0x5b321d, { solid: true, yaw: 0.72 });
  z.tube(plaza.t, plaza.r, 0.3, 9, 9, 0.06, 0xf3d9b8, { sides: 36, studs: true });

  // Fortress built from chocolate squares.
  for (let y = 0; y < 4; y++) {
    const tone = y % 2 ? 0x7a4527 : 0x643619;
    z.box(tower.t, tower.r, y * 2.1, 15.6, 2.1, 15.6, 0x4b2917);
    for (let i = 0; i < 5; i++) {
      const along = (i - 2) * 3.15;
      for (const side of [-1, 1]) {
        z.box(tower.t + along, tower.r + side * 7.9, y * 2.1 + 0.15, 2.8, 1.8, 0.5, tone);
        z.box(tower.t + side * 7.9, tower.r + along, y * 2.1 + 0.15, 0.5, 1.8, 2.8, tone);
      }
    }
  }
  z.box(tower.t, tower.r, 8.2, 16.6, 0.2, 16.6, 0xfff0dc, { studs: true });
  const [x, zz] = z.at(tower.t, tower.r);
  physics.add(boxCollider(x, z.y, zz, 16.3, 8.4, 16.3, z.frame.yaw));

  z.tube(-6, 70, 0, 6, 6, 0.06, 0x3d2010, { sides: 32 });
  z.tube(-6, 70, 0.06, 4.6, 4.6, 0.03, 0x54301a, { sides: 32 });
  s.reserve(-6, 70, 7);

  s.scatter(6, 3, (t, r, rand) => {
    const yaw = rand() * 3;
    z.box(t, r, 0, 4.4, 6.2, 0.8, 0x4b2917, { yaw, solid: true });
    for (let i = 0; i < 6; i++) {
      const side = ((i % 2) - 0.5) * 2.05;
      z.box(t + Math.cos(yaw) * side, r + Math.sin(yaw) * side, 0.3 + Math.floor(i / 2) * 1.95, 1.75, 1.65, 1.05, 0x7a4527, { yaw });
    }
  });
  s.scatter(15, 1.7, (t, r, rand) => lollipop(z, t, r, [0xe13b2b, 0x23a455, 0x0f73d4, 0xff8c1a, 0x7b4fd0][Math.floor(rand() * 5)], rand() * 2 - 1, 0.9 + rand() * 0.6));
  s.scatter(9, 2, (t, r, rand) => {
    const [px, pz] = z.at(t, r);
    z.tube(t, r, 0, 1.3, 1.4, 1, rand() > 0.5 ? 0xffffff : 0xffb8d0, { sides: 20 });
    physics.add(roundCollider(px, z.y, pz, 1.35, 1)).bounce = 16;
  });
  s.scatter(12, 1.6, (t, r, rand) => {
    const color = rand() > 0.5 ? 0xff9fc2 : 0x9fe0d0;
    const [px, pz] = z.at(t, r);
    b.put(new THREE.TorusGeometry(0.95, 0.45, 10, 22), px, z.y + 0.45, pz, [1, 1, 1], 0xd9a45b, { pitch: Math.PI / 2 });
    b.put(new THREE.TorusGeometry(0.95, 0.42, 10, 22), px, z.y + 0.6, pz, [1, 1, 1], color, { pitch: Math.PI / 2 });
  });
}

function buildRibbonHills(b: BlockBuilder, physics: Physics) {
  const s = new Scenery(4, b, physics);
  const z = s.zone;
  const [plaza, tower] = SLOTS[3];
  const ribbons = [0xe13b2b, 0xffc81f, 0x23a455, 0x0f73d4, 0x7b4fd0];

  z.tube(plaza.t, plaza.r, 0, 10.4, 10.6, 0.3, 0x8f7be0, { sides: 40, solid: true });
  z.tube(plaza.t, plaza.r, 0.3, 9.4, 9.4, 0.05, 0xffffff, { sides: 40, studs: true });

  // Three stacked presents.
  const presents: [number, number, number, number, number][] = [
    [0, 4.2, 16.6, 0x23a4a0, 0xffc81f],
    [4.2, 3.2, 15.4, 0xffffff, 0xe13b2b],
    [7.4, 3, 16.4, 0x7b4fd0, 0xffc81f],
  ];
  for (const [h, height, wide, box, ribbon] of presents) {
    z.box(tower.t, tower.r, h, wide, height, wide, box, { studs: h > 7 });
    z.box(tower.t, tower.r, h, wide + 0.24, height - 0.1, 2, ribbon);
    z.box(tower.t, tower.r, h, 2, height - 0.1, wide + 0.24, ribbon);
  }
  const [x, zz] = z.at(tower.t, tower.r);
  physics.add(boxCollider(x, z.y, zz, 16.3, 10.4, 16.3, z.frame.yaw));

  // Ribbon arches over the main path.
  const path = PATHS[4];
  [[0, 1, 0.55], [1, 2, 0.45], [3, 4, 0.5]].forEach(([from, to, k], n) => {
    const t = path[from][0] + (path[to][0] - path[from][0]) * k;
    const r = path[from][1] + (path[to][1] - path[from][1]) * k;
    const along = Math.atan2(path[to][1] - path[from][1], path[to][0] - path[from][0]);
    for (let band = 0; band < 3; band++) {
      const radius = 5.6 - band * 0.62;
      for (let i = 0; i < 18; i++) {
        const angle = ((i + 0.5) / 18) * Math.PI;
        const side = Math.cos(angle) * radius;
        const [px, pz] = z.at(t - Math.sin(along) * side, r + Math.cos(along) * side);
        b.box(px, z.y + Math.sin(angle) * radius - 0.3, pz, 1.3, 0.62, 1.05, ribbons[(band + n) % 5], { yaw: z.frame.yaw + along, pitch: angle - Math.PI / 2 });
      }
    }
  });

  s.scatter(3, 5, (t, r) => {
    z.tube(t, r, 0, 0.2, 0.25, 11, 0xffffff, { sides: 10 });
    z.ball(t, r, 11.2, 0.6, 0.6, 0.6, 0xffc81f);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU;
      const [px, pz] = z.at(t + Math.cos(angle) * 2.3, r + Math.sin(angle) * 2.3);
      b.box(px, z.y + 0.4, pz, 0.42, 11, 0.06, ribbons[i % 5], { yaw: Math.atan2(px - z.at(t, r)[0], pz - z.at(t, r)[1]), pitch: -0.41 });
    }
  });
  s.scatter(18, 2, (t, r, rand) => gift(z, t, r, 1.4 + rand() * 1.5, ribbons[Math.floor(rand() * 5)], rand() > 0.5 ? 0xffffff : 0xffe27a, rand() * 2));
  s.scatter(16, 1.2, (t, r, rand) => {
    const height = 5 + rand() * 5;
    z.tube(t, r, 0, 0.03, 0.03, height, 0xffffff, { sides: 5 });
    z.ball(t, r, height + 1, 0.95, 1.2, 0.95, ribbons[Math.floor(rand() * 5)]);
  });
  s.scatter(10, 3.6, (t, r, rand) => z.ball(t, r, 0, 3 + rand(), 0.9 + rand() * 0.9, 3 + rand(), rand() > 0.5 ? 0xfcc4d8 : 0xe98fb4));
}

function buildVolcanoLand(b: BlockBuilder, physics: Physics, glow: BlockBuilder) {
  const s = new Scenery(5, b, physics);
  const z = s.zone;
  const hot = new Zone(z.frame, z.y, glow, physics);
  s.reserve(VOLCANO.t, VOLCANO.r, 30);
  s.reserve(VOLCANO.t, VOLCANO.r - 28, 7);
  const [plaza] = SLOTS[4];
  z.tube(plaza.t, plaza.r, 0, 10.4, 10.8, 0.32, 0x6a6474, { sides: 10, solid: true, studs: true });

  s.scatter(26, 1.8, (t, r, rand) => {
    const size = 1 + rand() * 1.5;
    z.box(t, r, -0.2, size * 1.5, size * 1.1, size * 1.2, 0x36323d, { yaw: rand() * 3 });
    z.box(t + size * 0.4, r - size * 0.3, -0.2, size, size * 1.7, size * 0.9, 0x5a5464, { yaw: rand() * 3 });
    const [px, pz] = z.at(t, r);
    physics.add(roundCollider(px, z.y, pz, size * 0.85, size * 1.2)).camera = false;
  });
  s.scatter(10, 1.4, (t, r, rand) => {
    const high = 3 + rand() * 4;
    z.tube(t, r, 0, 0.7, 1, high, 0x24212a, { sides: 6, yaw: rand(), solid: true });
    hot.tube(t, r, high, 0.45, 0.45, 0.1, 0xff7a26, { sides: 6 });
  });
  s.scatter(7, 3.2, (t, r, rand) => {
    // Cooling pools: dark rim, bright heart. Only the streams on the volcano burn.
    const size = 2 + rand();
    z.tube(t, r, 0, size + 0.5, size + 0.8, 0.22, 0x2b2832, { sides: 9, yaw: rand() * 3 });
    hot.tube(t, r, 0.22, size, size, 0.03, 0xff5a1f, { sides: 9 });
    hot.tube(t, r, 0.25, size * 0.55, size * 0.55, 0.02, 0xffb02e, { sides: 9 });
    noCamera(z.wall(t, r, 0, size * 1.7, 1.2, size * 1.7));
  });
  s.scatter(30, 1.4, (t, r, rand) => {
    const yaw = rand() * 3;
    hot.box(t, r, 0.01, 3 + rand() * 2, 0.05, 0.35, 0xff6a1f, { yaw });
    hot.box(t + 0.5, r + 0.6, 0.01, 1.8, 0.05, 0.25, 0xffa02e, { yaw: yaw + 0.8 });
  });
  s.scatter(9, 1.6, (t, r, rand) => {
    z.box(t, r, 0, 0.5, 3.6, 0.5, 0x2b2320, { roll: 0.08 });
    for (const side of [-1, 1]) z.box(t + side * 0.5, r, 2 + rand(), 0.24, 1.7, 0.24, 0x2b2320, { roll: side * -0.7 });
  });
}

function buildTower(b: BlockBuilder, physics: Physics) {
  const tiers = [
    [-4, 7, CENTER_R + 1.4, 0x0b56a0],
    [7, 4.6, CENTER_R + 0.6, 0x0f73d4],
    [11.6, 4.4, CENTER_R + 1.2, 0xffffff],
    [16, 2, CENTER_R, 0xffc81f],
  ];
  for (const [y, height, radius, color] of tiers) b.tube(0, y, 0, radius, radius, height + (y < 0 ? 4 : 0), color, { sides: 48 });
  b.tube(0, CENTER_Y - 0.02, 0, CENTER_R, CENTER_R, 0.04, 0xf7fafc, { sides: 48, studs: true });
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * TAU;
    b.box(Math.cos(angle) * (CENTER_R + 0.7), 12.6, Math.sin(angle) * (CENTER_R + 0.7), 2.4, 2.4, 1.6, i % 2 ? 0xe13b2b : 0x0f73d4, { yaw: -angle + Math.PI / 2 });
  }
  // Podium: second, first, third.
  for (const [x, height, color] of [[-4.2, 1.5, 0xc9d3dc], [0, 2.4, 0xffc81f], [4.2, 1, 0xd58a4a]]) {
    b.box(x, CENTER_Y, -6, 4, height, 4, color, { studs: true });
    physics.add(boxCollider(x, CENTER_Y, -6, 4, height, 4));
  }
  for (const x of [-9.5, 9.5]) {
    b.box(x, CENTER_Y, -14, 1, 11, 1, 0x16233b);
    physics.add(boxCollider(x, CENTER_Y, -14, 1, 11, 1)).camera = false;
  }
}

export const PODIUM: [number, number, number][] = [
  [0, CENTER_Y + 2.4, -6],
  [-4.2, CENTER_Y + 1.5, -6],
  [4.2, CENTER_Y + 1, -6],
];

/** Static scenery plus the few pieces that move on their own. */
export class Decor {
  readonly group = new THREE.Group();
  private flag: THREE.Mesh;
  private flagHome: Float32Array;
  private sails = new THREE.Group();

  constructor(statics: BlockBuilder[], glow: BlockBuilder, physics: Physics, brick: THREE.Material) {
    buildGround(statics[6], physics);
    buildSchool(statics[0], physics, this.group);
    buildPizzaVillage(statics[1], physics, glow);
    buildOrchard(statics[2], physics);
    buildChocolateValley(statics[3], physics);
    buildRibbonHills(statics[4], physics);
    buildVolcanoLand(statics[5], physics, glow);
    buildTower(statics[6], physics);

    // Red and white flag in the school yard.
    const cloth = new THREE.PlaneGeometry(3, 2, 12, 2).translate(1.5, 0, 0);
    const position = cloth.getAttribute("position");
    const colors: number[] = [];
    const uneven = cloth.toNonIndexed();
    const flat = uneven.getAttribute("position");
    for (let i = 0; i < flat.count; i += 3) {
      const middle = (flat.getY(i) + flat.getY(i + 1) + flat.getY(i + 2)) / 3;
      const c = new THREE.Color(middle > 0 ? "#e0201b" : "#ffffff");
      for (let n = 0; n < 3; n++) colors.push(c.r, c.g, c.b);
    }
    uneven.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    this.flag = new THREE.Mesh(uneven, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.flagHome = new Float32Array(flat.array);
    position.needsUpdate = true;
    const [x, z] = place(sliceFrames[0], 4, 113);
    this.flag.position.set(x, SLICE_Y[0] + 8.7, z);
    this.group.add(this.flag);

    const blades = new BlockBuilder();
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU;
      blades.box(Math.cos(angle) * 2.9, Math.sin(angle) * 2.9 - 0.5, 0, 5.2, 1, 0.14, 0xffffff, { roll: angle });
    }
    blades.tube(0, 0, -0.3, 0.4, 0.4, 0.7, 0xd9542f, { pitch: Math.PI / 2 });
    this.sails.add(blades.mesh(brick));
    const [mx, mz] = place(sliceFrames[2], -46, 134 - 2.9);
    this.sails.position.set(mx, SLICE_Y[2] + 8.6, mz);
    this.sails.rotation.y = Math.atan2(-sliceFrames[2].bx, -sliceFrames[2].bz);
    this.group.add(this.sails);
  }

  draw(time: number) {
    const position = this.flag.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const x = this.flagHome[i * 3];
      position.setZ(i, Math.sin(x * 2.3 - time * 5) * 0.1 * x);
    }
    position.needsUpdate = true;
    this.sails.children[0].rotation.z = time * 0.7;
  }
}
