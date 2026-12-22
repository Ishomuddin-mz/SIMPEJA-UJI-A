import { groundHeight } from "./layout";

export const BODY_R = 0.38;
export const BODY_H = 1.9;
export const GRAVITY = 32;
export const JUMP_SPEED = 12.6;
export const RUN_SPEED = 9;

/** Ledges up to this height are walked onto without jumping. */
const STEP = 0.62;
/** A little forgiveness for jumps that land just below an edge. */
const LEDGE = 0.25;
const SNAP = 0.42;
const CELL = 8;

export interface Collider {
  round: boolean;
  x: number;
  z: number;
  y0: number;
  y1: number;
  hx: number;
  hz: number;
  cos: number;
  sin: number;
  on: boolean;
  /** Large enough to push the camera forward. */
  camera: boolean;
  /** Launch speed for trampolines, 0 for normal ground. */
  bounce: number;
  moving: boolean;
  /** Movement during the last step, passed on to whoever stands on top. */
  dx: number;
  dy: number;
  dz: number;
  onStand: (() => void) | null;
  stamp: number;
}

function collider(round: boolean, x: number, y0: number, z: number, hx: number, h: number, hz: number, yaw: number): Collider {
  return {
    round,
    x,
    z,
    y0,
    y1: y0 + h,
    hx,
    hz,
    cos: Math.cos(yaw),
    sin: Math.sin(yaw),
    on: true,
    camera: Math.max(hx, hz) > 1.4 && h > 1.5,
    bounce: 0,
    moving: false,
    dx: 0,
    dy: 0,
    dz: 0,
    onStand: null,
    stamp: 0,
  };
}

export const boxCollider = (x: number, y0: number, z: number, sx: number, h: number, sz: number, yaw = 0) =>
  collider(false, x, y0, z, sx / 2, h, sz / 2, yaw);
export const roundCollider = (x: number, y0: number, z: number, r: number, h: number) => collider(true, x, y0, z, r, h, r, 0);

export interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  ground: Collider | null;
  jumped: boolean;
  bounced: boolean;
  /** Downward speed at touchdown, 0 when nothing was hit this step. */
  impact: number;
}

/** Upright cylinder against blocks, drums and the slice ground. */
export class Physics {
  private cells = new Map<number, Collider[]>();
  private movers: Collider[] = [];
  private near: Collider[] = [];
  private stamp = 0;
  private nx = 0;
  private nz = 0;

  private keys(c: Collider): number[] {
    const ex = c.round ? c.hx : Math.abs(c.hx * c.cos) + Math.abs(c.hz * c.sin);
    const ez = c.round ? c.hx : Math.abs(c.hx * c.sin) + Math.abs(c.hz * c.cos);
    const keys: number[] = [];
    for (let i = Math.floor((c.x - ex) / CELL); i <= Math.floor((c.x + ex) / CELL); i++) {
      for (let j = Math.floor((c.z - ez) / CELL); j <= Math.floor((c.z + ez) / CELL); j++) keys.push(this.key(i, j));
    }
    return keys;
  }

  private key(i: number, j: number) {
    return (i + 512) * 1024 + j + 512;
  }

  add(c: Collider, moving = false): Collider {
    c.moving = moving;
    if (moving) this.movers.push(c);
    else {
      for (const key of this.keys(c)) {
        const cell = this.cells.get(key);
        if (cell) cell.push(c);
        else this.cells.set(key, [c]);
      }
    }
    return c;
  }

  remove(c: Collider) {
    this.movers = this.movers.filter((item) => item !== c);
    for (const key of this.keys(c)) {
      const cell = this.cells.get(key);
      if (cell) this.cells.set(key, cell.filter((item) => item !== c));
    }
  }

  private collect(x: number, z: number, reach: number) {
    this.near.length = 0;
    this.stamp++;
    for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) {
      for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) {
        for (const c of this.cells.get(this.key(i, j)) ?? []) {
          if (!c.on || c.stamp === this.stamp) continue;
          c.stamp = this.stamp;
          this.near.push(c);
        }
      }
    }
    for (const c of this.movers) {
      if (c.on && Math.abs(c.x - x) < c.hx + c.hz + reach && Math.abs(c.z - z) < c.hx + c.hz + reach) this.near.push(c);
    }
  }

  /** Signed distance from a point to a footprint; stores the outward direction. */
  private gap(c: Collider, x: number, z: number): number {
    const dx = x - c.x;
    const dz = z - c.z;
    if (c.round) {
      const d = Math.hypot(dx, dz);
      this.nx = d > 1e-6 ? dx / d : 1;
      this.nz = d > 1e-6 ? dz / d : 0;
      return d - c.hx;
    }
    const lx = dx * c.cos - dz * c.sin;
    const lz = dx * c.sin + dz * c.cos;
    const ox = Math.abs(lx) - c.hx;
    const oz = Math.abs(lz) - c.hz;
    let px = 0;
    let pz = 0;
    let d: number;
    if (ox > 0 || oz > 0) {
      px = Math.max(ox, 0);
      pz = Math.max(oz, 0);
      d = Math.hypot(px, pz);
      px /= d;
      pz /= d;
    } else if (ox > oz) {
      px = 1;
      d = ox;
    } else {
      pz = 1;
      d = oz;
    }
    if (lx < 0) px = -px;
    if (lz < 0) pz = -pz;
    this.nx = px * c.cos + pz * c.sin;
    this.nz = -px * c.sin + pz * c.cos;
    return d;
  }

  step(b: Body, dt: number) {
    const held = b.grounded;
    b.impact = 0;
    b.bounced = false;
    if (held && b.ground?.moving && b.ground.on) {
      b.x += b.ground.dx;
      b.y += b.ground.dy;
      b.z += b.ground.dz;
    }

    const fromX = b.x;
    const fromZ = b.z;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    this.collect(b.x, b.z, BODY_R + 0.4);
    const lift = held ? STEP : LEDGE;

    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.near) {
        if (b.y >= c.y1 - 0.001 || b.y + BODY_H <= c.y0 + 0.001) continue;
        const gap = this.gap(c, b.x, b.z);
        if (gap >= BODY_R) continue;
        if (b.vy <= 0 && c.y1 - b.y <= lift) {
          b.y = c.y1;
          continue;
        }
        b.x += this.nx * (BODY_R - gap);
        b.z += this.nz * (BODY_R - gap);
        const into = b.vx * this.nx + b.vz * this.nz;
        if (into < 0) {
          b.vx -= into * this.nx;
          b.vz -= into * this.nz;
        }
      }
    }

    // Slice edges are cliffs: slide along them instead of sticking.
    let ground = groundHeight(b.x, b.z);
    if (ground > b.y + lift) {
      if (groundHeight(b.x, fromZ) <= b.y + lift) {
        b.z = fromZ;
        b.vz = 0;
      } else if (groundHeight(fromX, b.z) <= b.y + lift) {
        b.x = fromX;
        b.vx = 0;
      } else {
        b.x = fromX;
        b.z = fromZ;
        b.vx = b.vz = 0;
      }
      ground = groundHeight(b.x, b.z);
    }
    if (ground > b.y) b.y = ground;

    const before = b.y;
    b.vy = Math.max(b.vy - GRAVITY * dt, -42);
    let next = before + b.vy * dt;
    b.grounded = false;
    b.ground = null;
    if (b.vy <= 0) {
      const reach = held && !b.jumped ? SNAP : 0;
      let top = ground <= before + 0.05 && ground >= next - reach ? ground : -Infinity;
      let on: Collider | null = null;
      for (const c of this.near) {
        if (c.y1 <= top || c.y1 > before + (c.moving ? 0.3 : 0.05) || c.y1 < next - reach) continue;
        if (this.gap(c, b.x, b.z) < BODY_R) {
          top = c.y1;
          on = c;
        }
      }
      if (top > -Infinity) {
        next = top;
        b.impact = -b.vy;
        if (on?.bounce) {
          b.vy = on.bounce;
          b.bounced = true;
          b.jumped = true;
        } else {
          b.vy = 0;
          b.grounded = true;
          b.ground = on;
          b.jumped = false;
          on?.onStand?.();
        }
      }
    } else {
      for (const c of this.near) {
        if (c.y0 < before + BODY_H - 0.05 || c.y0 > next + BODY_H) continue;
        if (this.gap(c, b.x, b.z) < BODY_R) {
          next = c.y0 - BODY_H;
          b.vy = 0;
        }
      }
    }
    b.y = next;
  }

  /** Height of whatever is directly below a point, for the round shadow. */
  floorBelow(x: number, y: number, z: number): number {
    let top = groundHeight(x, z);
    if (top > y + 0.3) top = -Infinity;
    this.collect(x, z, 0.1);
    for (const c of this.near) {
      if (c.y1 > top && c.y1 <= y + 0.3 && this.gap(c, x, z) < 0.15) top = c.y1;
    }
    return top;
  }

  /** True when a point is inside something the camera should not enter. */
  blocks(x: number, y: number, z: number): boolean {
    if (groundHeight(x, z) > y - 0.25) return true;
    this.collect(x, z, 0.3);
    return this.near.some((c) => c.camera && y > c.y0 - 0.2 && y < c.y1 + 0.2 && this.gap(c, x, z) < 0.3);
  }
}
