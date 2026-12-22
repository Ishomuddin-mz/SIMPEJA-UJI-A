"use client";

import { ArrowLeft, Settings, Shirt } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { api } from "@/lib/api";
import { updateProfile, useProfile } from "@/lib/profile";
import type { KisiRow, RoomOrder, SetSummary } from "@/lib/types";
import { AvatarPicker } from "./avatar-picker";
import { KisiTable } from "./kisi-table";
import { SharePanel } from "./share-panel";

type Screen = "home" | "avatar" | "join" | "create" | "kisi";

interface Props {
  ready: boolean;
  sets: SetSummary[];
  /** Question grid of the built-in set. */
  kisi: { title: string; rows: KisiRow[] };
  initialRoom: string | null;
  onPlay: (code: string) => Promise<void>;
  onSettings: () => void;
}

const message = (error: unknown) => (error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.");

export function MainMenu({ ready, sets, kisi, initialRoom, onPlay, onSettings }: Props) {
  const [screen, setScreen] = useState<Screen>("home");
  const [room, setRoom] = useState(initialRoom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { name } = useProfile();
  const nameField = useRef<HTMLInputElement>(null);

  function open(next: Screen) {
    setError(null);
    setScreen(next);
  }

  async function play(code: string) {
    if (!name.trim()) {
      setScreen("home");
      setError("Tulis namamu dulu, ya.");
      nameField.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onPlay(code);
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
    }
  }

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col p-4 landscape:justify-center landscape:pl-[max(1rem,5vw)] portrait:justify-between">
      <header className="pointer-events-auto landscape:w-[min(27rem,48vw)] portrait:mx-auto portrait:w-full portrait:max-w-sm">
        <h1>
          <Logo className="w-full drop-shadow-[0_6px_0_rgb(10_40_80/0.22)] short:w-56" />
        </h1>
      </header>

      <div className="plate studs pointer-events-auto mt-6 flex max-h-[min(38rem,74dvh)] w-full flex-col landscape:w-[min(27rem,48vw)] short:mt-3 short:max-h-[84dvh] portrait:mx-auto portrait:mt-0 portrait:max-w-md">
        <div className="min-h-0 overflow-y-auto overscroll-contain p-5 pb-6 short:p-3 short:pb-4">
          {screen === "home" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void play(room ?? "UMUM");
              }}
            >
              <p className="mb-4 text-lg leading-snug short:hidden">Misi baru! Ikuti keseruan jelajah pecahan dengan pembilang satu!</p>
              <label htmlFor="nama" className="font-display text-lg short:sr-only">
                Nama kamu
              </label>
              <div className="mt-1.5 flex gap-2 short:mt-0">
                <input
                  id="nama"
                  ref={nameField}
                  className="field text-lg font-bold"
                  value={name}
                  onChange={(event) => updateProfile({ name: event.target.value })}
                  placeholder="Tulis namamu"
                  maxLength={16}
                  autoComplete="off"
                  aria-invalid={error !== null && !name.trim()}
                />
                <button type="button" className="brick brick-mist shrink-0" onClick={() => open("avatar")}>
                  <Shirt className="size-5" strokeWidth={2.5} aria-hidden />
                  Karakter
                </button>
              </div>
              <Problem text={error} />
              <button type="submit" className="brick brick-sun studs mt-5 min-h-15 w-full text-2xl short:mt-3 short:min-h-11" disabled={!ready || busy}>
                {!ready ? "Menyiapkan dunia…" : busy ? "Masuk…" : room ? `Masuk Ruang ${room}` : "Main Sekarang"}
              </button>
              <div className="mt-3 grid grid-cols-2 gap-2 short:mt-2">
                <button type="button" className="brick brick-sea px-2 whitespace-nowrap short:min-h-10 short:text-base" onClick={() => open("join")}>
                  Gabung Ruang
                </button>
                <button type="button" className="brick brick-sea px-2 whitespace-nowrap short:min-h-10 short:text-base" onClick={() => open("create")}>
                  Buat Ruang
                </button>
              </div>
              <button type="button" className="brick brick-sea mt-2 w-full short:min-h-10 short:text-base" onClick={() => open("kisi")}>
                Kisi-Kisi Soal
              </button>
              {room && (
                <button type="button" className="link mt-3" onClick={() => setRoom(null)}>
                  Main di ruang umum saja
                </button>
              )}
              <nav className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t-2 border-line pt-3 short:mt-2.5 short:gap-x-3 short:pt-1.5 short:text-sm">
                <Link className="link" href="/peringkat">
                  Peringkat
                </Link>
                <Link className="link" href="/guru">
                  Unggah Soal
                </Link>
                <button type="button" className="link ml-auto inline-flex items-center gap-1.5" onClick={onSettings}>
                  <Settings className="size-4" strokeWidth={2.75} aria-hidden />
                  Pengaturan
                </button>
              </nav>
            </form>
          )}

          {screen === "avatar" && (
            <>
              <Back title="Karaktermu" onBack={() => open("home")} />
              <AvatarPicker />
            </>
          )}

          {screen === "join" && (
            <>
              <Back title="Gabung ruang" onBack={() => open("home")} />
              <JoinForm ready={ready} busy={busy} error={error} onPlay={play} />
            </>
          )}

          {screen === "kisi" && (
            <>
              <Back title="Kisi-kisi soal" onBack={() => open("home")} />
              <KisiTable title={kisi.title} rows={kisi.rows} />
            </>
          )}

          {screen === "create" && (
            <>
              <Back title="Buat ruang" onBack={() => open("home")} />
              <CreateForm sets={sets} ready={ready} busy={busy} error={error} onPlay={play} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="mt-2 font-bold text-tomato">
      {text}
    </p>
  ) : null;
}

function Back({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <button type="button" className="brick brick-mist brick-square" onClick={onBack} aria-label="Kembali">
        <ArrowLeft className="size-5" strokeWidth={3} aria-hidden />
      </button>
      <h2 className="text-2xl">{title}</h2>
    </div>
  );
}

interface PlayProps {
  ready: boolean;
  busy: boolean;
  error: string | null;
  onPlay: (code: string) => Promise<void>;
}

function JoinForm({ ready, busy, error, onPlay }: PlayProps) {
  const [code, setCode] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (code) void onPlay(code);
      }}
    >
      <label htmlFor="kode">Masukkan kode ruang dari guru atau temanmu.</label>
      <input
        id="kode"
        className="field mt-2 text-center font-display text-3xl tracking-[0.2em]"
        value={code}
        onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
        placeholder="KODE"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        autoFocus
      />
      <Problem text={error} />
      <button type="submit" className="brick brick-sun mt-4 w-full text-xl" disabled={!ready || busy || code.length < 4}>
        {busy ? "Masuk…" : "Masuk Ruang"}
      </button>
    </form>
  );
}

function Choice({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-3 rounded-[10px] border-2 border-line px-3 py-2 has-checked:border-sea has-checked:bg-mist has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-sea">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="size-5 shrink-0 accent-sea outline-none" />
      <span className="min-w-0 grow">{children}</span>
    </label>
  );
}

function CreateForm({ sets, ready, busy, error, onPlay }: PlayProps & { sets: SetSummary[] }) {
  const [setId, setSetId] = useState(sets[0]?.id ?? 0);
  const [picked, setPicked] = useState<RoomOrder | null>(null);
  // The built-in questions keep their own numbers, which the question grid refers to.
  const order = picked ?? (sets.find((set) => set.id === setId)?.builtin ? "berkas" : "bertahap");
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);

  async function create(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    setProblem(null);
    try {
      setCode((await api<{ code: string }>("/api/rooms", { body: { setId, order } })).code);
    } catch (reason) {
      setProblem(message(reason));
    } finally {
      setCreating(false);
    }
  }

  if (code) return <RoomReady code={code} ready={ready} busy={busy} error={error} onPlay={onPlay} />;

  return (
    <form onSubmit={create}>
      <fieldset>
        <legend className="font-display text-lg">Pilih soal</legend>
        <div className="mt-1.5 grid gap-2">
          {sets.map((set) => (
            <Choice key={set.id} name="soal" checked={set.id === setId} onChange={() => setSetId(set.id)}>
              <span className="block truncate font-bold">{set.title}</span>
              <span className="text-ink-soft">{set.count} soal</span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <p className="mt-2">
        <Link className="link" href="/guru">
          Unggah soal sendiri
        </Link>
      </p>
      <fieldset className="mt-4">
        <legend className="font-display text-lg">Urutan soal</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          <Choice name="urutan" checked={order === "bertahap"} onChange={() => setPicked("bertahap")}>
            Mudah ke sulit
          </Choice>
          <Choice name="urutan" checked={order === "berkas"} onChange={() => setPicked("berkas")}>
            Seperti berkas
          </Choice>
        </div>
      </fieldset>
      <Problem text={problem} />
      <button type="submit" className="brick brick-sun mt-5 w-full text-xl" disabled={creating || !setId}>
        {creating ? "Membuat…" : "Buat Ruang"}
      </button>
    </form>
  );
}

function RoomReady({ code, ready, busy, error, onPlay }: PlayProps & { code: string }) {
  return (
    <div>
      <SharePanel code={code} isPublic={false} />
      <Problem text={error} />
      <button type="button" className="brick brick-sun mt-4 w-full text-xl" disabled={!ready || busy} onClick={() => void onPlay(code)}>
        {busy ? "Masuk…" : "Masuk Bermain"}
      </button>
      <p className="mt-3">
        <Link className="link" href={`/peringkat?ruang=${code}`} target="_blank">
          Buka papan peringkat kelas
        </Link>
      </p>
    </div>
  );
}
