"use client";

import { FolderOpen, LogOut, Move, Volume2 } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/modal";
import { CONTROL_IDS, CONTROLS, type ControlId } from "@/game/controls";
import type { Engine } from "@/game/engine";
import { updateSettings, useSettings, type Quality, type StickMode, type TouchMode } from "@/game/settings";
import { TRACKS } from "@/lib/tracks";
import { Slider } from "./slider";

const TABS = [
  { id: "tampilan", name: "Tampilan" },
  { id: "kontrol", name: "Kontrol" },
  { id: "musik", name: "Musik" },
  { id: "bantuan", name: "Bantuan" },
] as const;
export type SettingsTab = (typeof TABS)[number]["id"];

interface Props {
  engine: Engine | null;
  tab: SettingsTab;
  onTab: (tab: SettingsTab) => void;
  onClose: () => void;
  onLayout: () => void;
  /** Only given while a game is running. */
  onLeave: (() => void) | null;
}

export function SettingsDialog({ engine, tab, onTab, onClose, onLayout, onLeave }: Props) {
  // Lives here so a chosen song keeps its name while switching tabs.
  const [songName, setSongName] = useState<string | null>(null);
  return (
    <Modal
      title="Pengaturan"
      onClose={onClose}
      action={
        onLeave && (
          <button type="button" className="brick brick-mist" onClick={onLeave}>
            <LogOut className="size-5" strokeWidth={2.5} aria-hidden />
            Keluar
          </button>
        )
      }
      toolbar={
        <div role="tablist" aria-label="Bagian pengaturan" className="grid grid-cols-4 gap-1 rounded-xl bg-mist p-1">
          {TABS.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls="isi-pengaturan"
              onClick={() => onTab(id)}
              className="min-h-10 rounded-lg px-1 font-display text-ink-soft aria-selected:bg-sea aria-selected:text-white sm:text-lg"
            >
              {name}
            </button>
          ))}
        </div>
      }
    >
      <div id="isi-pengaturan" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-[min(24rem,42dvh)]">
        {tab === "tampilan" && <DisplayTab />}
        {tab === "kontrol" && <ControlTab onLayout={onLayout} />}
        {tab === "musik" && <MusicTab engine={engine} songName={songName} onSong={setSongName} />}
        {tab === "bantuan" && <HelpTab />}
      </div>
    </Modal>
  );
}

const QUALITIES: { id: Quality; name: string }[] = [
  { id: "auto", name: "Otomatis" },
  { id: "rendah", name: "Ringan" },
  { id: "sedang", name: "Sedang" },
  { id: "tinggi", name: "Tajam" },
];

function useShownControls() {
  const { layout } = useSettings();
  return {
    layout,
    show: (id: ControlId, shown: boolean) => updateSettings({ layout: { ...layout, [id]: { ...layout[id], shown } } }),
  };
}

function DisplayTab() {
  const { showNotices, showRanking, quality } = useSettings();
  const { layout, show } = useShownControls();
  return (
    <>
      <Toggle label="Peta di pojok layar" value={layout.map.shown} onChange={(shown) => show("map", shown)} />
      <Toggle label="Notifikasi permainan" value={showNotices} onChange={(value) => updateSettings({ showNotices: value })} />
      <Toggle label="Peringkat di layar lebar" value={showRanking} onChange={(value) => updateSettings({ showRanking: value })} />
      <Options label="Kualitas grafis" value={quality} list={QUALITIES} onChange={(value) => updateSettings({ quality: value })} />
      <p className="mt-2 text-sm text-ink-soft">Pilih Ringan jika permainan terasa patah-patah.</p>
    </>
  );
}

const STICKS: { id: StickMode; name: string }[] = [
  { id: "tetap", name: "Diam di tempat" },
  { id: "ikut", name: "Ikut jempol" },
];
const TOUCH: { id: TouchMode; name: string }[] = [
  { id: "auto", name: "Otomatis" },
  { id: "selalu", name: "Selalu" },
  { id: "sembunyi", name: "Jangan" },
];

function ControlTab({ onLayout }: { onLayout: () => void }) {
  const { stickMode, stickSense, touch, camera } = useSettings();
  const { layout, show } = useShownControls();
  return (
    <>
      <button type="button" className="brick brick-sun mt-1 w-full" onClick={onLayout}>
        <Move className="size-5" strokeWidth={2.75} aria-hidden />
        Atur Letak, Ukuran, dan Transparansi
      </button>
      <Options label="Jenis joystick" value={stickMode} list={STICKS} onChange={(value) => updateSettings({ stickMode: value })} />
      <div className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <Slider label="Kepekaan joystick" value={stickSense} onChange={(value) => updateSettings({ stickSense: value })} />
        <Slider label="Kecepatan kamera" value={camera} min={15} onChange={(value) => updateSettings({ camera: value })} />
      </div>
      <Options label="Tampilkan joystick dan tombol sentuh" value={touch} list={TOUCH} onChange={(value) => updateSettings({ touch: value })} />
      <fieldset className="mt-4">
        <legend className="font-bold">Tombol yang tampil saat bermain</legend>
        <div className="grid gap-x-6 sm:grid-cols-2">
          {CONTROL_IDS.filter((id) => id !== "settings" && id !== "map").map((id) => (
            <Toggle key={id} label={CONTROLS[id].name} value={layout[id].shown} onChange={(shown) => show(id, shown)} />
          ))}
        </div>
      </fieldset>
    </>
  );
}

function MusicTab({ engine, songName, onSong }: { engine: Engine | null; songName: string | null; onSong: (name: string) => void }) {
  const { music, effects, track } = useSettings();
  return (
    <>
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <Slider label="Volume musik" value={music} onChange={(value) => updateSettings({ music: value })} />
        <Slider label="Volume efek suara" value={effects} onChange={(value) => updateSettings({ effects: value })} />
      </div>
      <div role="radiogroup" aria-label="Pilih lagu" className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {TRACKS.map(({ id, name, mood }) => (
          <Track key={id} name={name} mood={mood} checked={track === id} onSelect={() => updateSettings({ track: id })} />
        ))}
        {(songName || track === "sendiri") && (
          <Track name={songName ?? "Lagu sendiri"} mood="Dari perangkatmu" checked={track === "sendiri"} onSelect={() => updateSettings({ track: "sendiri" })} />
        )}
      </div>
      <label className="brick brick-mist mt-3 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-sea">
        <FolderOpen className="size-5" strokeWidth={2.5} aria-hidden />
        Pakai Lagu Sendiri
        <input
          type="file"
          accept="audio/*"
          className="sr-only"
          disabled={!engine}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file || !engine) return;
            engine.audio.useFile(file);
            onSong(file.name.replace(/\.[^.]+$/, ""));
            updateSettings({ track: "sendiri" });
          }}
        />
      </label>
      <p className="mt-1.5 text-sm text-ink-soft">Lagumu tidak dikirim ke mana pun dan dipakai sampai halaman ditutup.</p>
    </>
  );
}

const GUIDE = [
  ["Jalan", "Joystick, WASD, atau tombol panah"],
  ["Lompat", "Tombol lompat atau Spasi"],
  ["Putar kamera", "Geser layar atau mouse"],
  ["Perbesar", "Cubit layar atau roda mouse"],
  ["Buka kotak misteri", "Tombol Buka, E, atau tabrak kotaknya"],
  ["Pilih jawaban", "Ketuk, injak ubin, atau tekan 1 sampai 5"],
  ["Kunci jawaban", "Tombol Kunci Jawaban, E, atau Enter"],
  ["Peta, peringkat, sapa", "Tombol di layar, atau M, R, T"],
];

function HelpTab() {
  return (
    <>
      <p>Waktu hanya berjalan saat soal terbuka, dari kotak dibuka sampai jawaban dikunci. Berjalan-jalan di pulau tidak dihitung.</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
        {GUIDE.map(([does, how]) => (
          <div key={does} className="contents">
            <dt className="font-bold">{does}</dt>
            <dd className="text-ink-soft">{how}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-4 border-b border-line font-bold last:border-0">
      {label}
      <input type="checkbox" role="switch" className="switch" checked={value} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function Options<T extends string>({ label, value, list, onChange }: { label: string; value: T; list: { id: T; name: string }[]; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="mt-3">
      <p className="font-bold">{label}</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {list.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={value === id}
            onClick={() => onChange(id)}
            className="min-h-11 grow rounded-[10px] border-2 border-line px-3 font-bold aria-checked:border-sea aria-checked:bg-sea aria-checked:text-white"
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function Track({ name, mood, checked, onSelect }: { name: string; mood: string; checked: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className="flex min-h-12 items-center gap-3 rounded-[10px] border-2 border-line px-3 text-left hover:border-ink-soft aria-checked:border-sea aria-checked:bg-mist"
    >
      <span className="min-w-0 grow">
        <span className="block truncate font-bold">{name}</span>
        <span className="block text-sm text-ink-soft">{mood}</span>
      </span>
      {checked && <Volume2 className="size-5 shrink-0 text-sea" strokeWidth={2.75} aria-label="Sedang diputar" />}
    </button>
  );
}
