export type Action = "confirm" | "map" | "settings" | "ranking" | "greet" | `option${1 | 2 | 3 | 4 | 5}`;

const ACTIONS: Record<string, Action> = {
  KeyE: "confirm",
  Enter: "confirm",
  KeyM: "map",
  Escape: "settings",
  KeyP: "settings",
  KeyR: "ranking",
  KeyT: "greet",
  Digit1: "option1",
  Digit2: "option2",
  Digit3: "option3",
  Digit4: "option4",
  Digit5: "option5",
};
const MOVES: Record<string, [number, number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

/** Keyboard, mouse and touch combined into one movement vector and a few actions. */
export class Input {
  /** Off while a menu or dialog is in front of the game. */
  enabled = false;
  private stick = { x: 0, y: 0 };
  /** With the jump button hidden, a quick tap on the screen jumps instead. */
  tapToJump = false;
  onAction: (action: Action) => void = () => undefined;
  private keys = new Set<string>();
  private jumpHeld = false;
  /** A tap waits here until a frame has seen it, however slow the phone is. */
  private jumpWaiting = false;
  private jumpAt = 0;
  private pointers = new Map<number, { x: number; y: number; at: number; travel: number }>();
  private look = { x: 0, y: 0, zoom: 0 };

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.keyDown);
    window.addEventListener("keyup", this.keyUp);
    window.addEventListener("blur", this.release);
    canvas.addEventListener("pointerdown", this.pointerDown);
    canvas.addEventListener("pointermove", this.pointerMove);
    canvas.addEventListener("pointerup", this.pointerUp);
    canvas.addEventListener("pointercancel", this.pointerUp);
    canvas.addEventListener("wheel", this.wheel, { passive: false });
    canvas.addEventListener("contextmenu", this.prevent);
  }

  private keyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (!this.enabled || event.ctrlKey || event.metaKey || event.altKey || target.closest?.("input, textarea, select")) return;
    if (event.code in MOVES) {
      event.preventDefault();
      this.keys.add(event.code);
    } else if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) this.press(true);
    } else if (event.code in ACTIONS && !event.repeat) {
      // Enter on a focused button already activates that button.
      if (event.code === "Enter" && target.closest?.("button, a")) return;
      event.preventDefault();
      this.onAction(ACTIONS[event.code]);
    }
  };

  private keyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
    if (event.code === "Space") {
      // Also stops a focused button from firing on Space release mid-jump.
      if (this.enabled && !(event.target as HTMLElement).closest?.("input, textarea, select")) event.preventDefault();
      this.press(false);
    }
  };

  private pointerDown = (event: PointerEvent) => {
    this.canvas.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, at: event.timeStamp, travel: 0 });
  };

  private pointerMove = (event: PointerEvent) => {
    const last = this.pointers.get(event.pointerId);
    if (!last) return;
    const others = [...this.pointers].filter(([id]) => id !== event.pointerId);
    if (others.length) {
      const [, other] = others[0];
      this.look.zoom += (Math.hypot(last.x - other.x, last.y - other.y) - Math.hypot(event.clientX - other.x, event.clientY - other.y)) * 0.03;
    } else {
      this.look.x += event.clientX - last.x;
      this.look.y += event.clientY - last.y;
    }
    last.travel += Math.abs(event.clientX - last.x) + Math.abs(event.clientY - last.y);
    last.x = event.clientX;
    last.y = event.clientY;
  };

  private pointerUp = (event: PointerEvent) => {
    const last = this.pointers.get(event.pointerId);
    // Event times come from the touch itself, so a stuttering phone cannot stretch a tap.
    const tap = last && event.type === "pointerup" && event.timeStamp - last.at < 300 && last.travel < 14;
    if (tap && this.tapToJump && event.pointerType === "touch") this.queueJump();
    this.pointers.delete(event.pointerId);
  };

  private wheel = (event: WheelEvent) => {
    event.preventDefault();
    this.look.zoom += Math.sign(event.deltaY) * 1.1;
  };

  private prevent = (event: Event) => event.preventDefault();

  release = () => {
    this.keys.clear();
    this.pointers.clear();
    this.stick = { x: 0, y: 0 };
    this.jumpHeld = this.jumpWaiting = false;
  };

  /** On-screen joystick, each axis from -1 to 1. */
  steer(x: number, y: number) {
    this.stick = { x, y };
  }

  press(down: boolean) {
    this.jumpHeld = down;
    if (down) this.queueJump();
  }

  private queueJump() {
    this.jumpWaiting = true;
    this.jumpAt = performance.now();
  }

  /** True while held, and briefly after a tap so early presses still count. */
  get jump(): boolean {
    return this.enabled && (this.jumpHeld || this.jumpWaiting);
  }

  clearJump() {
    this.jumpWaiting = false;
  }

  /** Called after every frame; forgets taps that came too early to be useful. */
  endFrame() {
    if (performance.now() - this.jumpAt > 130) this.jumpWaiting = false;
  }

  move(): { x: number; y: number } {
    if (!this.enabled) return { x: 0, y: 0 };
    let { x, y } = this.stick;
    for (const key of this.keys) {
      x += MOVES[key][0];
      y += MOVES[key][1];
    }
    const length = Math.hypot(x, y);
    return length > 1 ? { x: x / length, y: y / length } : { x, y };
  }

  get dragging(): boolean {
    return this.pointers.size > 0;
  }

  takeLook() {
    const look = this.look;
    this.look = { x: 0, y: 0, zoom: 0 };
    return look;
  }

  dispose() {
    window.removeEventListener("keydown", this.keyDown);
    window.removeEventListener("keyup", this.keyUp);
    window.removeEventListener("blur", this.release);
    this.canvas.removeEventListener("pointerdown", this.pointerDown);
    this.canvas.removeEventListener("pointermove", this.pointerMove);
    this.canvas.removeEventListener("pointerup", this.pointerUp);
    this.canvas.removeEventListener("pointercancel", this.pointerUp);
    this.canvas.removeEventListener("wheel", this.wheel);
    this.canvas.removeEventListener("contextmenu", this.prevent);
  }
}
