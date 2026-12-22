import { MAX_SAMPLES } from "@/lib/trail";

type Pose = [x: number, y: number, z: number, heading: number, anim: number];
const same = (a: Pose, b: Pose) => a.every((value, i) => value === b[i]);
const round = (value: number) => Math.round(value * 100) / 100;

/** Remembers the player's own movement between two updates. */
export class TrailRecorder {
  private steps: { at: number; pose: Pose }[] = [];
  private current: Pose = [0, 0, 0, 0, 0];
  private recordedAt = -Infinity;

  record(now: number, interval: number, x: number, y: number, z: number, heading: number, anim: number) {
    this.current = [round(x), round(y), round(z), round(heading), anim];
    if (now - this.recordedAt < interval) return;
    this.recordedAt = now;
    const [before, last] = this.steps.slice(-2);
    // Standing still needs only its first and last moment.
    if (last && same(before.pose, this.current) && same(last.pose, this.current)) last.at = now;
    else this.steps.push({ at: now, pose: this.current });
    if (this.steps.length >= MAX_SAMPLES) this.steps.shift();
  }

  /** The recorded steps plus the present position, as described in lib/trail.ts. */
  read(now: number): number[] {
    return [...this.steps.flatMap(({ at, pose }) => [Math.min(20_000, Math.round(now - at)), ...pose]), 0, ...this.current];
  }

  delivered(until: number) {
    this.steps = this.steps.filter((step) => step.at > until);
  }

  reset() {
    this.steps = [];
  }
}
