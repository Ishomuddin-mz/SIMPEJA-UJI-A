"use client";

import { FileUp, Pencil, PlusCircle, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type DragEvent } from "react";
import { SharePanel } from "@/components/game/share-panel";
import { Modal } from "@/components/modal";
import { api } from "@/lib/api";
import { ownerKey } from "@/lib/storage";
import type { ParsedFile, QuestionDraft, SetSummary } from "@/lib/types";
import { DraftEditor, emptyDraft } from "./draft-editor";

interface Editing {
  id: number | null;
  title: string;
  questions: QuestionDraft[];
  notes: string[];
}

const message = (error: unknown) => (error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.");
const key = () => ({ "x-owner-key": ownerKey() });

export function QuestionManager({ initial }: { initial: SetSummary[] }) {
  const [sets, setSets] = useState(initial);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<{ code: string; title: string } | null>(null);
  const [removing, setRemoving] = useState<SetSummary | null>(null);

  // The server marks which sets belong to this browser.
  const refresh = useCallback(async () => {
    try {
      setSets((await api<{ sets: SetSummary[] }>("/api/question-sets", { headers: key() })).sets);
    } catch {
      // The list from the first page load is still shown.
    }
  }, []);
  useEffect(() => {
    let current = true;
    api<{ sets: SetSummary[] }>("/api/question-sets", { headers: key() })
      .then((data) => current && setSets(data.sets))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  function start(next: Editing) {
    setNotice(null);
    setError(null);
    setEditing(next);
    window.scrollTo({ top: 0 });
  }

  async function attempt(run: () => Promise<void>) {
    setError(null);
    setNotice(null);
    try {
      await run();
    } catch (problem) {
      setError(message(problem));
    }
  }

  const edit = (set: SetSummary) =>
    attempt(async () => {
      const data = await api<{ title: string; questions: QuestionDraft[] }>(`/api/question-sets/${set.id}`, { headers: key() });
      start({ id: set.id, ...data, notes: [] });
    });

  const openRoom = (set: SetSummary) =>
    attempt(async () => {
      setRoom(await api<{ code: string; title: string }>("/api/rooms", { body: { setId: set.id, order: set.builtin ? "berkas" : "bertahap" } }));
    });

  const remove = (set: SetSummary) =>
    attempt(async () => {
      setRemoving(null);
      await api(`/api/question-sets/${set.id}`, { method: "DELETE", headers: key() });
      setNotice(`"${set.title}" sudah dihapus.`);
      await refresh();
    });

  if (editing) {
    return (
      <DraftEditor
        {...editing}
        onCancel={() => setEditing(null)}
        onSaved={async (title) => {
          setEditing(null);
          setNotice(`"${title}" tersimpan. Buat ruang untuk mulai bermain.`);
          window.scrollTo({ top: 0 });
          await refresh();
        }}
      />
    );
  }

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1.1fr_1fr]">
      <section>
        <h1 className="text-4xl">Unggah soal</h1>
        <p className="mt-2 max-w-prose text-lg">Soal, pilihan, kunci jawaban, dan pembahasan dibaca otomatis. Kamu bisa memeriksanya sebelum disimpan.</p>
        <Upload onParsed={(file) => start({ id: null, ...file })} onWrite={() => start({ id: null, title: "", questions: [emptyDraft()], notes: [] })} />
      </section>

      <section>
        <h2 className="text-2xl">Soal yang tersedia</h2>
        {notice && (
          <p role="status" className="mt-3 rounded-xl bg-leaf px-4 py-2.5 font-bold text-white">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 font-bold text-tomato">
            {error}
          </p>
        )}
        <ul className="mt-3 grid gap-3">
          {sets.map((set) => (
            <li key={set.id} className="plate p-4 pb-5">
              <p className="font-display text-xl leading-tight">{set.title}</p>
              <p className="mt-0.5 text-ink-soft">
                {set.count} soal
                {set.builtin && ", bawaan SIMPECA"}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="brick brick-sun" onClick={() => void openRoom(set)}>
                  <Users className="size-5" strokeWidth={2.5} aria-hidden />
                  Buat Ruang
                </button>
                {set.mine && (
                  <>
                    <button type="button" className="brick brick-mist" onClick={() => void edit(set)}>
                      <Pencil className="size-5" strokeWidth={2.5} aria-hidden />
                      Ubah
                    </button>
                    <button type="button" className="brick brick-mist" onClick={() => setRemoving(set)}>
                      <Trash2 className="size-5" strokeWidth={2.5} aria-hidden />
                      Hapus
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-ink-soft">Soal unggahanmu hanya bisa diubah dari perangkat ini.</p>
      </section>

      {room && (
        <Modal title={room.title} width="38rem" onClose={() => setRoom(null)}>
          <SharePanel code={room.code} isPublic={false} />
          <div className="mt-5 flex flex-wrap gap-2">
            <Link className="brick brick-sun" href={`/?ruang=${room.code}`}>
              Masuk Bermain
            </Link>
            <Link className="brick brick-mist" href={`/peringkat?ruang=${room.code}`} target="_blank">
              Papan Peringkat Kelas
            </Link>
          </div>
        </Modal>
      )}
      {removing && (
        <Modal
          title="Hapus soal ini?"
          width="28rem"
          onClose={() => setRemoving(null)}
          footer={
            <>
              <button type="button" className="brick brick-sun" onClick={() => void remove(removing)}>
                Hapus
              </button>
              <button type="button" className="brick brick-mist" onClick={() => setRemoving(null)}>
                Batal
              </button>
            </>
          }
        >
          <p>&quot;{removing.title}&quot; tidak bisa dipakai untuk ruang baru lagi. Ruang yang sudah dibuat tetap berjalan.</p>
        </Modal>
      )}
    </div>
  );
}

function Upload({ onParsed, onWrite }: { onParsed: (file: ParsedFile) => void; onWrite: () => void }) {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");

  async function send(field: "file" | "text", value: File | string) {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set(field, value);
      onParsed(await api<ParsedFile>("/api/question-sets/parse", { body: form, timeout: 60_000 }));
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file) void send("file", file);
  }

  return (
    <div className="mt-6">
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={`grid justify-items-center gap-1 rounded-2xl border-3 border-dashed px-5 py-10 text-center has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-sea ${over ? "border-sea bg-white" : "border-[#93abc2] bg-white/60 hover:border-sea hover:bg-white"}`}
      >
        <FileUp className="size-12 text-sea" strokeWidth={2} aria-hidden />
        <span className="mt-1 font-display text-2xl">{busy ? "Membaca soal…" : "Pilih atau jatuhkan berkas soal"}</span>
        <span className="text-ink-soft">Word (.docx), Excel (.xlsx), .csv, .txt, atau .json</span>
        <input
          type="file"
          accept=".docx,.xlsx,.csv,.txt,.json"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void send("file", file);
            event.target.value = "";
          }}
        />
      </label>
      {error && (
        <p role="alert" className="mt-3 font-bold text-tomato">
          {error}
        </p>
      )}
      <p className="mt-3">
        Butuh contoh?{" "}
        <a className="link" href="/contoh/contoh-soal.docx" download>
          Word
        </a>
        ,{" "}
        <a className="link" href="/contoh/contoh-soal.csv" download>
          Excel (CSV)
        </a>
        , atau{" "}
        <a className="link" href="/contoh/contoh-soal.txt" download>
          teks
        </a>
      </p>

      <h2 className="mt-8 text-2xl">Atau tempel teksnya</h2>
      <label htmlFor="teks" className="mt-1 block text-ink-soft">
        Salin seluruh isi dokumen, termasuk tabel kunci jawaban.
      </label>
      <textarea
        id="teks"
        rows={6}
        className="field mt-2"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={"1. Pada pecahan 1/8, angka 1 disebut …\nA. Penyebut\nB. Pembilang\nKunci: B"}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="brick brick-sea" disabled={busy || !text.trim()} onClick={() => void send("text", text)}>
          Baca Teks
        </button>
        <button type="button" className="brick" onClick={onWrite}>
          <PlusCircle className="size-5" strokeWidth={2.5} aria-hidden />
          Tulis Soal Sendiri
        </button>
      </div>
    </div>
  );
}
