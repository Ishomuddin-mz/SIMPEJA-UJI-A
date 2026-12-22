"use client";

import { EyeOff } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ScorePie } from "@/components/score-pie";
import { CONTROL_IDS, CONTROLS, controlSize, controlStyle, DEFAULT_LAYOUT, FADE_RANGE, SIZE_RANGE, type ControlId, type Layout, type Placement } from "@/game/controls";
import { updateSettings, useSettings } from "@/game/settings";
import { useWide } from "@/lib/screen";
import { CONTROL_ICONS, ScreenArea, StickFace } from "./control-layer";
import { Slider } from "./slider";

const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-6, 0],
  ArrowRight: [6, 0],
  ArrowUp: [0, -6],
  ArrowDown: [0, 6],
};

/** Drag controls around on the real screen, then fine-tune size, transparency and visibility. */
export function LayoutEditor({ onClose }: { onClose: () => void }) {
  const saved = useSettings().layout;
  const wide = useWide();
  const [draft, setDraft] = useState<Layout>(saved);
  const [active, setActive] = useState<ControlId>("stick");
  const [grab, setGrab] = useState<{ x: number; y: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const place = draft[active];

  const change = (patch: Partial<Placement>) => setDraft((now) => ({ ...now, [active]: { ...now[active], ...patch } }));

  /** Stores the distance to whichever corner is nearest. */
  function moveTo(id: ControlId, left: number, top: number) {
    const { clientWidth: w, clientHeight: h } = area.current!;
    const px = controlSize(id, draft[id], wide);
    const x = Math.round(Math.max(0, Math.min(w - px, left)));
    const y = Math.round(Math.max(0, Math.min(h - px, top)));
    const right = x + px / 2 > w / 2;
    const bottom = y + px / 2 > h / 2;
    setDraft((now) => ({ ...now, [id]: { ...now[id], right, bottom, dx: right ? w - x - px : x, dy: bottom ? h - y - px : y } }));
  }

  function pick(event: PointerEvent<HTMLButtonElement>, id: ControlId) {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    setActive(id);
    setGrab({ x: event.clientX - box.left, y: event.clientY - box.top });
  }

  function drag(event: PointerEvent, id: ControlId) {
    if (!grab || id !== active) return;
    const box = area.current!.getBoundingClientRect();
    moveTo(id, event.clientX - box.left - grab.x, event.clientY - box.top - grab.y);
  }

  function nudge(event: KeyboardEvent<HTMLButtonElement>, id: ControlId) {
    const step = NUDGE[event.key];
    if (!step) return;
    event.preventDefault();
    setActive(id);
    moveTo(id, event.currentTarget.offsetLeft + step[0], event.currentTarget.offsetTop + step[1]);
  }

  return (
    <section aria-label="Atur tata letak tombol" className="absolute inset-0 z-30 bg-ink/70">
      <ScreenArea ref={area}>
        {CONTROL_IDS.map((id) => {
          const item = draft[id];
          return (
            <button
              key={id}
              type="button"
              aria-label={`${CONTROLS[id].name}. Geser untuk memindahkan.`}
              aria-pressed={id === active}
              className={`absolute cursor-grab touch-none rounded-2xl outline-3 outline-offset-2 active:cursor-grabbing ${id === active ? "z-10 outline-sun" : "outline-white/60 outline-dashed"}`}
              style={controlStyle(item, controlSize(id, item, wide))}
              onPointerDown={(event) => pick(event, id)}
              onPointerMove={(event) => drag(event, id)}
              onPointerUp={() => setGrab(null)}
              onPointerCancel={() => setGrab(null)}
              onKeyDown={(event) => nudge(event, id)}
              onFocus={() => setActive(id)}
            >
              <span className="block size-full" style={{ opacity: item.shown ? 1 - item.fade / 100 : 0.25 }}>
                <Face id={id} />
              </span>
              {!item.shown && (
                <span className="absolute inset-0 grid place-items-center">
                  <EyeOff className="size-7 rounded-lg bg-ink p-1 text-white" strokeWidth={2.5} aria-hidden />
                </span>
              )}
            </button>
          );
        })}

        <div
          className={`plate absolute top-1/2 left-1/2 z-20 w-[min(23rem,56vw)] -translate-x-1/2 -translate-y-1/2 p-4 pb-5 transition-opacity max-sm:w-[86vw] short:p-3 short:pb-4 ${grab ? "pointer-events-none opacity-25" : ""}`}
        >
          <div className="flex items-center gap-3">
            <h2 className="text-xl">Atur tombol</h2>
            <label className="min-w-0 grow">
              <span className="sr-only">Tombol yang diatur</span>
              <select className="field font-bold" value={active} onChange={(event) => setActive(event.target.value as ControlId)}>
                {CONTROL_IDS.map((id) => (
                  <option key={id} value={id}>
                    {CONTROLS[id].name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="mt-2 text-sm text-ink-soft short:hidden">Geser tombol di layar ke tempat yang nyaman untuk jempolmu.</p>
          <div className="mt-2 grid grid-cols-2 gap-x-5 short:mt-1">
            <Slider label="Ukuran" value={place.size} min={SIZE_RANGE[0]} max={SIZE_RANGE[1]} unit="%" onChange={(size) => change({ size })} />
            <Slider label="Transparansi" value={place.fade} min={FADE_RANGE[0]} max={FADE_RANGE[1]} unit="%" onChange={(fade) => change({ fade })} />
          </div>
          <label className="mt-1 flex min-h-11 items-center justify-between gap-4 font-bold">
            Tampil saat bermain
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={place.shown}
              disabled={active === "settings"}
              onChange={(event) => change({ shown: event.target.checked })}
            />
          </label>
          <Note id={active} shown={place.shown} />
          <div className="mt-3 flex flex-wrap gap-2 short:mt-2">
            <button
              type="button"
              className="brick brick-sun grow"
              onClick={() => {
                updateSettings({ layout: draft });
                onClose();
              }}
            >
              Simpan
            </button>
            <button type="button" className="brick brick-mist" onClick={onClose}>
              Batal
            </button>
            <button type="button" className="brick brick-mist" onClick={() => setDraft(DEFAULT_LAYOUT)}>
              Atur Ulang
            </button>
          </div>
        </div>
      </ScreenArea>
    </section>
  );
}

/** Explains what still works once a control is hidden. */
function Note({ id, shown }: { id: ControlId; shown: boolean }) {
  let text = "";
  if (id === "settings") text = "Tombol ini selalu tampil supaya kamu bisa kembali ke pengaturan.";
  else if (!shown && id === "stick") text = "Joystick tetap bekerja: sentuh sisi kiri layar lalu geser.";
  else if (!shown && id === "jump") text = "Tanpa tombol ini, ketuk layar untuk melompat.";
  else if (!shown && id === "action") text = "Tombol Buka Kotak akan muncul di tengah layar.";
  return text ? <p className="text-sm text-ink-soft">{text}</p> : null;
}

function Face({ id }: { id: ControlId }) {
  if (id === "stick") return <StickFace />;
  if (id === "map") return <ScorePie correct={2} total={6} className="size-full" />;
  const Icon = CONTROL_ICONS[id];
  const main = id === "jump" || id === "action";
  return (
    <span className={`brick size-full min-h-0 rounded-[22%] p-0 pb-[5px] ${main ? "brick-sun" : ""}`}>
      <Icon className="size-[46%]" strokeWidth={2.75} aria-hidden />
    </span>
  );
}
