"use client";

import { ArrowUp, Gift, Maximize, Minimize, Settings, SmilePlus, Trophy, UserPlus, type LucideIcon } from "lucide-react";
import { useRef, useState, type PointerEvent, type ReactNode, type Ref } from "react";
import { controlSize, controlStyle, type ControlId } from "@/game/controls";
import type { Engine } from "@/game/engine";
import { useSettings } from "@/game/settings";
import { useGame } from "@/game/store";
import { PHRASES } from "@/lib/avatar";
import { toggleFullscreen, useCanFullscreen, useFullscreen, useWide } from "@/lib/screen";
import type { DialogName } from "./game-app";
import { WorldMap } from "./world-map";

/** The part of the screen that is safe from notches; layouts are measured inside it. */
export function ScreenArea({ children, className = "", ref }: { children: ReactNode; className?: string; ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      className={`absolute inset-0 p-[max(0.6rem,env(safe-area-inset-top))_max(0.6rem,env(safe-area-inset-right))_max(0.6rem,env(safe-area-inset-bottom))_max(0.6rem,env(safe-area-inset-left))] ${className}`}
    >
      <div ref={ref} className="relative size-full">
        {children}
      </div>
    </div>
  );
}

export const CONTROL_ICONS: Record<Exclude<ControlId, "stick" | "map">, LucideIcon> = {
  jump: ArrowUp,
  action: Gift,
  greet: SmilePlus,
  invite: UserPlus,
  fullscreen: Maximize,
  ranking: Trophy,
  settings: Settings,
};

const FACE = "brick size-full min-h-0 rounded-[22%] p-0 pb-[5px]";

function Slot({ id, wide, className = "", children }: { id: ControlId; wide: boolean; className?: string; children: ReactNode }) {
  const place = useSettings().layout[id];
  if (!place.shown) return null;
  return (
    <div
      className={`pointer-events-auto absolute touch-none ${className}`}
      style={{ ...controlStyle(place, controlSize(id, place, wide)), opacity: 1 - place.fade / 100 }}
    >
      {children}
    </div>
  );
}

interface Props {
  engine: Engine;
  greeting: boolean;
  setGreeting: (open: boolean) => void;
  onDialog: (name: DialogName) => void;
}

/** Every movable control, drawn where the player's own layout puts it. */
export function ControlLayer({ engine, greeting, setGreeting, onDialog }: Props) {
  const wide = useWide();
  const full = useFullscreen();
  const canFull = useCanFullscreen();
  const actionShown = useSettings().layout.action.shown;
  const panelOpen = useGame((s) => s.panelOpen);
  const prompt = useGame((s) => s.prompt);
  // On a phone the question card needs the whole screen.
  const quiet = panelOpen ? "short:hidden max-lg:portrait:hidden" : "";

  const button = (id: Exclude<ControlId, "stick" | "map">, label: string, onClick: () => void, Icon = CONTROL_ICONS[id]) => (
    <Slot id={id} wide={wide} className={quiet}>
      <button type="button" aria-label={label} title={label} className={FACE} onClick={onClick}>
        <Icon className="size-[46%]" strokeWidth={2.75} aria-hidden />
      </button>
    </Slot>
  );

  return (
    <>
      <Slot id="map" wide={wide} className={quiet}>
        <button type="button" aria-label="Buka peta besar" title="Peta (M)" onClick={() => onDialog("map")} className="size-full rounded-full ring-4 ring-ink/80">
          <WorldMap engine={engine} className="size-full" />
        </button>
      </Slot>
      {button("settings", "Pengaturan (Esc)", () => onDialog("settings"))}
      {button("ranking", "Peringkat (R)", () => onDialog("ranking"))}
      {canFull && button("fullscreen", full ? "Keluar dari layar penuh" : "Layar penuh", toggleFullscreen, full ? Minimize : undefined)}
      {button("invite", "Undang teman", () => onDialog("invite"))}
      {button("greet", "Sapa teman (T)", () => setGreeting(!greeting))}

      <div className={`hidden touch:block ${quiet}`}>
        <Joystick engine={engine} wide={wide} />
        <Slot id="jump" wide={wide}>
          <button
            type="button"
            aria-label="Lompat"
            className={`${FACE} brick-sun touch-none`}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              engine.input.press(true);
            }}
            onPointerUp={() => engine.input.press(false)}
            onPointerCancel={() => engine.input.press(false)}
            onContextMenu={(event) => event.preventDefault()}
          >
            <ArrowUp className="size-1/2" strokeWidth={3.5} aria-hidden />
          </button>
        </Slot>
      </div>

      {prompt && prompt.blockedBy === null && (
        <>
          <Slot id="action" wide={wide} className="hidden touch:block">
            <button type="button" className={`${FACE} brick-sun animate-throb flex-col gap-0.5 text-base`} onClick={() => void engine.openBox()}>
              <Gift className="size-[42%]" strokeWidth={2.75} aria-hidden />
              Buka
            </button>
          </Slot>
          <button
            type="button"
            className={`brick brick-sun animate-throb pointer-events-auto absolute bottom-20 left-1/2 -translate-x-1/2 text-xl whitespace-nowrap ${actionShown ? "touch:hidden" : ""}`}
            onClick={() => void engine.openBox()}
          >
            <Gift className="size-6" strokeWidth={2.5} aria-hidden />
            Buka Kotak Misteri
            <kbd aria-hidden className="grid size-6 place-items-center rounded-md bg-ink/85 font-display text-sm text-white touch:hidden">
              E
            </kbd>
          </button>
        </>
      )}
      {prompt && prompt.blockedBy !== null && (
        <p className="hud absolute bottom-20 left-1/2 -translate-x-1/2 px-4 py-2 font-bold whitespace-nowrap">Jawab Soal {prompt.blockedBy + 1} dulu</p>
      )}

      {greeting && <GreetMenu engine={engine} onDone={() => setGreeting(false)} />}
    </>
  );
}

interface Hold {
  pointer: number;
  /** Centre of the pad, relative to the control layer. */
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/**
 * Fixed joystick, or one that appears under the thumb. When hidden it keeps
 * working invisibly on the left half of the screen.
 */
function Joystick({ engine, wide }: { engine: Engine; wide: boolean }) {
  const { layout, stickMode, stickSense } = useSettings();
  const layer = useRef<HTMLDivElement>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const place = layout.stick;
  const px = controlSize("stick", place, wide);
  const style = controlStyle(place, px);
  const roaming = stickMode === "ikut" || !place.shown;
  // Low sensitivity needs a longer push before the character runs at full speed.
  const reach = (px / 2) * (1.3 - stickSense / 105);

  function push(event: PointerEvent, from: Pick<Hold, "pointer" | "x" | "y">) {
    const box = layer.current!.getBoundingClientRect();
    let dx = (event.clientX - box.left - from.x) / reach;
    let dy = (event.clientY - box.top - from.y) / reach;
    const length = Math.hypot(dx, dy);
    if (length > 1) {
      dx /= length;
      dy /= length;
    }
    setHold({ ...from, dx, dy });
    engine.input.steer(length < 0.14 ? 0 : dx, length < 0.14 ? 0 : -dy);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (hold) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const box = layer.current!.getBoundingClientRect();
    const zone = event.currentTarget.getBoundingClientRect();
    const x = roaming ? event.clientX : zone.left + zone.width / 2;
    const y = roaming ? event.clientY : zone.top + zone.height / 2;
    push(event, { pointer: event.pointerId, x: x - box.left, y: y - box.top });
  }

  function release(event: PointerEvent) {
    if (event.pointerId !== hold?.pointer) return;
    setHold(null);
    engine.input.steer(0, 0);
  }

  const pad = roaming && hold ? { width: px, height: px, left: hold.x - px / 2, top: hold.y - px / 2 } : style;
  return (
    <div ref={layer} className="pointer-events-none absolute inset-0">
      {place.shown && (
        <div className="absolute" style={{ ...pad, opacity: 1 - place.fade / 100 }}>
          <StickFace dx={hold?.dx} dy={hold?.dy} />
        </div>
      )}
      <div
        aria-label="Joystick"
        className={`pointer-events-auto absolute touch-none ${roaming ? "bottom-0 left-0 h-4/5 w-1/2" : "rounded-full"}`}
        style={roaming ? undefined : style}
        onPointerDown={start}
        onPointerMove={(event) => event.pointerId === hold?.pointer && push(event, hold)}
        onPointerUp={release}
        onPointerCancel={release}
      />
    </div>
  );
}

export function StickFace({ dx = 0, dy = 0 }: { dx?: number; dy?: number }) {
  return (
    <div className="relative size-full rounded-full border-4 border-white bg-ink/40">
      <div
        className="absolute inset-[28%] rounded-[30%] bg-white shadow-[inset_0_-5px_0_var(--color-line)]"
        style={{ translate: `${dx * 62}% ${dy * 62}%` }}
      />
    </div>
  );
}

const GESTURES = [
  { code: 3, name: "Lambai" },
  { code: 4, name: "Joget" },
  { code: 5, name: "Hore" },
];

/** Preset phrases and moves; free typing would need a moderator in class. */
function GreetMenu({ engine, onDone }: { engine: Engine; onDone: () => void }) {
  const choose = (run: () => void) => () => {
    run();
    onDone();
  };
  return (
    <div className="plate animate-drop pointer-events-auto absolute bottom-0 left-1/2 z-10 grid w-[min(26rem,92vw)] -translate-x-1/2 grid-cols-3 gap-1.5 p-3 pb-4">
      {PHRASES.map((phrase, i) => (
        <button key={phrase} type="button" className="min-h-11 rounded-lg bg-mist px-1 leading-tight font-bold hover:bg-line" onClick={choose(() => engine.say(i))}>
          {phrase}
        </button>
      ))}
      {GESTURES.map(({ code, name }) => (
        <button key={code} type="button" className="min-h-11 rounded-lg bg-sun font-display hover:brightness-105" onClick={choose(() => engine.gesture(code))}>
          {name}
        </button>
      ))}
    </div>
  );
}
