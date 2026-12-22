import type { ColorRepresentation } from "three";
import type { BlockBuilder, BlockOptions } from "./builder";
import { crossFrames, facing, place, SLICE_Y, sliceFrames, type Frame, type Point } from "./layout";
import { boxCollider, roundCollider, type Collider, type Physics } from "./physics";

interface ZoneOptions extends BlockOptions {
  solid?: boolean;
  sides?: number;
}

/**
 * Places blocks in local coordinates: `a` along the direction of play, `b`
 * away from the centre, `h` above the base height.
 */
export class Zone {
  constructor(
    readonly frame: Frame,
    readonly y: number,
    readonly builder: BlockBuilder,
    readonly physics: Physics,
  ) {}

  static slice(i: number, builder: BlockBuilder, physics: Physics) {
    return new Zone(sliceFrames[i], SLICE_Y[i], builder, physics);
  }

  static crossing(k: number, builder: BlockBuilder, physics: Physics) {
    return new Zone(crossFrames[k], 0, builder, physics);
  }

  at(a: number, b: number): Point {
    return place(this.frame, a, b);
  }

  /** Rotation for an object whose front should look along (a, b). */
  face(a: number, b: number): number {
    return facing(this.frame, a, b);
  }

  box(a: number, b: number, h: number, sa: number, height: number, sb: number, color: ColorRepresentation, o: ZoneOptions = {}): Collider | null {
    const [x, z] = this.at(a, b);
    const yaw = this.frame.yaw + (o.yaw ?? 0);
    this.builder.box(x, this.y + h, z, sa, height, sb, color, { ...o, yaw });
    return o.solid ? this.physics.add(boxCollider(x, this.y + h, z, sa, height, sb, yaw)) : null;
  }

  roof(a: number, b: number, h: number, sa: number, height: number, sb: number, color: ColorRepresentation) {
    const [x, z] = this.at(a, b);
    this.builder.roof(x, this.y + h, z, sa, height, sb, color, { yaw: this.frame.yaw });
  }

  tube(a: number, b: number, h: number, top: number, bottom: number, height: number, color: ColorRepresentation, o: ZoneOptions = {}): Collider | null {
    const [x, z] = this.at(a, b);
    this.builder.tube(x, this.y + h, z, top, bottom, height, color, { ...o, yaw: this.frame.yaw + (o.yaw ?? 0) });
    return o.solid ? this.physics.add(roundCollider(x, this.y + h, z, Math.max(top, bottom), height)) : null;
  }

  ball(a: number, b: number, h: number, ra: number, height: number, rb: number, color: ColorRepresentation) {
    const [x, z] = this.at(a, b);
    this.builder.ball(x, this.y + h, z, ra, height, rb, color);
  }

  /** Invisible wall. */
  wall(a: number, b: number, h: number, sa: number, height: number, sb: number): Collider {
    const [x, z] = this.at(a, b);
    const wall = boxCollider(x, this.y + h, z, sa, height, sb, this.frame.yaw);
    wall.camera = false;
    return this.physics.add(wall);
  }
}
