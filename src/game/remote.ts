import type { Scene, Sprite } from "three";
import { SAMPLE } from "@/lib/trail";
import type { AvatarConfig } from "@/lib/types";
import { ANIM, Avatar } from "./avatar";
import { disposeSprite, nameTag, speechBubble } from "./labels";
import { RUN_SPEED } from "./physics";

const FAR = 125;
/** Anything faster than this between two samples is a respawn, not a run. */
const TELEPORT = 14;

interface Sample {
  at: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  anim: number;
}

export interface View {
  /** Metres between the camera and a point. */
  distance(x: number, z: number): number;
  /** True for a point between the camera and the player's own character. */
  inTheWay(x: number, z: number): boolean;
}

/** Name and speech bubble floating above a character. */
export class Overhead {
  private tag: Sprite | null = null;
  private bubble: Sprite | null = null;
  private until = 0;

  constructor(private avatar: Avatar) {}

  setName(name: string) {
    if (this.tag) disposeSprite(this.tag);
    this.tag = nameTag(name);
    this.tag.position.y = 2.75;
    this.avatar.root.add(this.tag);
  }

  say(text: string) {
    if (this.bubble) disposeSprite(this.bubble);
    this.bubble = speechBubble(text);
    this.bubble.position.y = this.tag ? 3.5 : 3;
    this.avatar.root.add(this.bubble);
    this.until = performance.now() + 3600;
  }

  draw() {
    if (this.bubble && performance.now() > this.until) {
      disposeSprite(this.bubble);
      this.bubble = null;
    }
  }

  dispose() {
    if (this.tag) disposeSprite(this.tag);
    if (this.bubble) disposeSprite(this.bubble);
  }
}

/** Another player in the room. */
export class Remote {
  readonly avatar: Avatar;
  readonly overhead: Overhead;
  /** False while the server does not list this player among those nearby. */
  listed = true;
  private listedAt = performance.now();
  private reportedAt = -Infinity;
  private samples: Sample[] = [];
  private shadows = true;
  private snap = true;

  constructor(scene: Scene, name: string, config: AvatarConfig) {
    this.avatar = new Avatar(config);
    this.overhead = new Overhead(this.avatar);
    this.overhead.setName(name);
    this.avatar.root.visible = false;
    scene.add(this.avatar.root);
  }

  /** Marks who is nearby. Returns true once somebody has been away long enough to be forgotten. */
  list(listed: boolean, now: number): boolean {
    if (listed) this.listedAt = now;
    else if (this.listed) this.snap = true;
    this.listed = listed;
    return now - this.listedAt > 8000;
  }

  /** Adds the trail reported at `at` (server clock), which was `local` on this device's clock. */
  push(at: number, local: number, trail: number[]) {
    if (at <= this.reportedAt) return;
    this.reportedAt = at;
    for (let i = 0; i < trail.length; i += SAMPLE) {
      const [age, x, y, z, heading, anim] = trail.slice(i, i + SAMPLE);
      const last = this.samples[this.samples.length - 1];
      if (last && local - age <= last.at) continue;
      if (last && Math.hypot(last.x - x, last.z - z) > TELEPORT) {
        this.samples = [];
        this.snap = true;
      }
      this.samples.push({ at: local - age, x, y, z, heading, anim });
    }
    if (this.samples.length > 60) this.samples.splice(0, this.samples.length - 60);
  }

  /**
   * `delay` draws others slightly in the past, so movement stays smooth between
   * updates. Distant characters are skipped, and only close ones cast a shadow.
   */
  draw(dt: number, now: number, delay: number, shadowRange: number, view: View) {
    const time = now - delay;
    while (this.samples.length > 2 && this.samples[1].at <= time) this.samples.shift();
    const from = this.samples[0];
    const { root } = this.avatar;
    if (!from) return;
    const to = this.samples[1] ?? from;
    const k = to === from ? 1 : Math.min(1, Math.max(0, (time - from.at) / (to.at - from.at)));
    const away = view.distance(to.x, to.z);
    root.visible = this.listed && away < FAR && !view.inTheWay(to.x, to.z);
    if (!root.visible) return;
    if (away < shadowRange !== this.shadows) {
      this.shadows = !this.shadows;
      this.avatar.setShadows(this.shadows);
    }
    // Small corrections are smoothed out; a respawn is not.
    const follow = this.snap ? 1 : 1 - Math.exp(-dt * 18);
    this.snap = false;
    const turn = Math.atan2(Math.sin(to.heading - from.heading), Math.cos(to.heading - from.heading));
    const { position } = root;
    position.x += (from.x + (to.x - from.x) * k - position.x) * follow;
    position.y += (from.y + (to.y - from.y) * k - position.y) * follow;
    position.z += (from.z + (to.z - from.z) * k - position.z) * follow;
    root.rotation.y = from.heading + turn * k;
    const waiting = time > to.at + 150;
    this.avatar.animate(dt, { speed: to.anim === ANIM.run && !waiting ? RUN_SPEED : 0, air: to.anim === ANIM.air && !waiting, action: to.anim });
    this.overhead.draw();
  }

  dispose() {
    this.overhead.dispose();
    this.avatar.dispose();
  }
}
