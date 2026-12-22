"use client";

import { ImageUp, Plus, Trash2, X } from "lucide-react";
import { useId, useState } from "react";
import { QuestionFigure } from "@/components/question-figure";
import { api } from "@/lib/api";
import { VISUAL_NAMES } from "@/lib/figure";
import { PAD_COLORS } from "@/lib/levels";
import { ownerKey } from "@/lib/storage";
import { optionLetter } from "@/lib/text";
import { COGNITIVE_LEVELS, VISUAL_KINDS, type Cognitive, type QuestionDraft, type VisualKind } from "@/lib/types";

export const emptyDraft = (): QuestionDraft => ({
  text: "",
  options: ["", "", "", ""],
  correctIndex: null,
  explanation: "",
  cognitive: null,
  visual: null,
  image: null,
});

interface Props {
  id: number | null;
  title: string;
  questions: QuestionDraft[];
  notes: string[];
  onCancel: () => void;
  onSaved: (title: string) => Promise<void>;
}

function problemOf(draft: QuestionDraft): string | null {
  if (draft.text.trim().length < 3) return "Tulis pertanyaannya.";
  if (draft.options.length < 2 || draft.options.some((option) => !option.trim())) return "Isi semua pilihan jawaban, atau hapus yang kosong.";
  if (draft.correctIndex === null) return "Pilih jawaban yang benar.";
  return null;
}

/** Large photos are shrunk in the browser, so uploads stay quick on school internet. */
async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL("image/png");
  return png.length < 900_000 ? png : canvas.toDataURL("image/jpeg", 0.85);
}

export function DraftEditor({ id, title: firstTitle, questions, notes, onCancel, onSaved }: Props) {
  const [title, setTitle] = useState(firstTitle);
  // Stable keys keep focus in the right field when a question is removed.
  const [items, setItems] = useState(() => questions.map((draft, key) => ({ key, draft })));
  const [nextKey, setNextKey] = useState(questions.length);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (key: number, patch: Partial<QuestionDraft>) =>
    setItems((now) => now.map((item) => (item.key === key ? { ...item, draft: { ...item.draft, ...patch } } : item)));
  const broken = items.filter(({ draft }) => problemOf(draft) !== null);

  async function save() {
    setChecked(true);
    setError(null);
    if (title.trim().length < 3) {
      document.getElementById("judul")?.focus();
      return setError("Beri judul soal, minimal 3 huruf.");
    }
    if (broken.length > 0) {
      document.getElementById(`soal-${broken[0].key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return setError(`${broken.length} soal belum lengkap.`);
    }
    setSaving(true);
    try {
      await api(id === null ? "/api/question-sets" : `/api/question-sets/${id}`, {
        method: id === null ? "POST" : "PUT",
        body: { title: title.trim(), ownerKey: ownerKey(), questions: items.map(({ draft }) => draft) },
        timeout: 60_000,
      });
      await onSaved(title.trim());
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Soal belum tersimpan. Coba lagi.");
      setSaving(false);
    }
  }

  return (
    <div>
      <h1 className="text-4xl">{id === null ? "Periksa soal" : "Ubah soal"}</h1>
      {notes.length > 0 && (
        <ul className="mt-4 grid gap-1 rounded-xl bg-sun/30 px-4 py-3">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <label htmlFor="judul" className="mt-5 block font-display text-lg">
        Judul soal
      </label>
      <input id="judul" className="field mt-1 max-w-xl text-lg font-bold" value={title} maxLength={80} placeholder="Contoh: Pecahan kelas 3" onChange={(event) => setTitle(event.target.value)} />

      <ol className="mt-6 grid gap-5">
        {items.map(({ key, draft }, i) => (
          <DraftCard
            key={key}
            anchor={`soal-${key}`}
            number={i + 1}
            draft={draft}
            problem={checked ? problemOf(draft) : null}
            onChange={(patch) => change(key, patch)}
            onRemove={items.length > 1 ? () => setItems((now) => now.filter((item) => item.key !== key)) : null}
          />
        ))}
      </ol>
      {items.length < 50 && (
        <button
          type="button"
          className="brick mt-5"
          onClick={() => {
            setItems((now) => [...now, { key: nextKey, draft: emptyDraft() }]);
            setNextKey(nextKey + 1);
          }}
        >
          <Plus className="size-5" strokeWidth={3} aria-hidden />
          Tambah Soal
        </button>
      )}

      <div className="plate sticky bottom-3 z-10 mt-8 flex flex-wrap items-center gap-3 p-3 pb-4">
        <p className="grow px-1 font-bold" aria-live="polite">
          {error ? <span className="text-tomato">{error}</span> : `${items.length} soal`}
        </p>
        <button type="button" className="brick brick-mist" onClick={onCancel}>
          Batal
        </button>
        <button type="button" className="brick brick-sun text-xl" disabled={saving} onClick={() => void save()}>
          {saving ? "Menyimpan…" : "Simpan Soal"}
        </button>
      </div>
    </div>
  );
}

interface CardProps {
  anchor: string;
  number: number;
  draft: QuestionDraft;
  problem: string | null;
  onChange: (patch: Partial<QuestionDraft>) => void;
  onRemove: (() => void) | null;
}

function DraftCard({ anchor, number, draft, problem, onChange, onRemove }: CardProps) {
  const id = useId();
  const setOption = (index: number, value: string) => onChange({ options: draft.options.map((option, i) => (i === index ? value : option)) });

  function removeOption(index: number) {
    const { correctIndex } = draft;
    onChange({
      options: draft.options.filter((_, i) => i !== index),
      correctIndex: correctIndex === null || correctIndex === index ? null : correctIndex - (correctIndex > index ? 1 : 0),
    });
  }

  return (
    <li id={anchor} className={`plate scroll-mt-4 p-5 pb-6 ${problem ? "outline-3 outline-tomato" : ""}`}>
      <div className="flex items-center justify-between">
        <h2 className="text-xl">Soal {number}</h2>
        {onRemove && (
          <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 font-bold text-ink-soft hover:bg-mist hover:text-tomato" onClick={onRemove}>
            <Trash2 className="size-4" strokeWidth={2.5} aria-hidden />
            Hapus
          </button>
        )}
      </div>
      {problem && (
        <p role="alert" className="font-bold text-tomato">
          {problem}
        </p>
      )}

      <div className="mt-2 grid gap-5 md:grid-cols-[1fr_15rem]">
        <div>
          <label htmlFor={`${id}-teks`} className="font-bold">
            Pertanyaan
          </label>
          <textarea id={`${id}-teks`} rows={3} className="field mt-1" value={draft.text} maxLength={600} onChange={(event) => onChange({ text: event.target.value })} />

          <fieldset className="mt-3">
            <legend className="font-bold">Pilihan (tandai yang benar)</legend>
            <ul className="mt-1 grid gap-2">
              {draft.options.map((option, i) => (
                <li key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`${id}-kunci`}
                    checked={draft.correctIndex === i}
                    onChange={() => onChange({ correctIndex: i })}
                    aria-label={`Pilihan ${optionLetter(i)} benar`}
                    className="size-6 shrink-0 accent-leaf"
                  />
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg font-display text-lg text-white" style={{ background: PAD_COLORS[i] }} aria-hidden>
                    {optionLetter(i)}
                  </span>
                  <input className={`field ${draft.correctIndex === i ? "border-leaf font-bold" : ""}`} aria-label={`Isi pilihan ${optionLetter(i)}`} value={option} maxLength={200} onChange={(event) => setOption(i, event.target.value)} />
                  {draft.options.length > 2 && (
                    <button type="button" aria-label={`Hapus pilihan ${optionLetter(i)}`} className="grid size-10 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-mist hover:text-tomato" onClick={() => removeOption(i)}>
                      <X className="size-5" strokeWidth={2.5} aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {draft.options.length < 5 && (
              <button type="button" className="link mt-2" onClick={() => onChange({ options: [...draft.options, ""] })}>
                Tambah pilihan
              </button>
            )}
          </fieldset>

          <label htmlFor={`${id}-bahas`} className="mt-3 block font-bold">
            Pembahasan
          </label>
          <textarea id={`${id}-bahas`} rows={2} className="field mt-1" value={draft.explanation} maxLength={1000} onChange={(event) => onChange({ explanation: event.target.value })} />
        </div>

        <FigureFields id={id} draft={draft} onChange={onChange} />
      </div>
    </li>
  );
}

function FigureFields({ id, draft, onChange }: { id: string; draft: QuestionDraft; onChange: (patch: Partial<QuestionDraft>) => void }) {
  const [error, setError] = useState<string | null>(null);
  const { visual, image } = draft;

  function pick(kind: string) {
    if (!kind) onChange({ visual: null, image: null });
    else onChange({ image: null, visual: { parts: 4, shaded: 1, ...visual, kind: kind as VisualKind } });
  }

  async function upload(file: File) {
    try {
      onChange({ image: await shrinkImage(file), visual: null });
      setError(null);
    } catch {
      setError("Gambar ini tidak bisa dibuka. Gunakan PNG atau JPG.");
    }
  }

  const clampNumber = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(value)) || min));

  return (
    <div className="grid content-start gap-3">
      <label className="block">
        <span className="font-bold">Tingkat kesulitan</span>
        <select className="field mt-1" value={draft.cognitive ?? ""} onChange={(event) => onChange({ cognitive: (event.target.value || null) as Cognitive | null })}>
          <option value="">Tidak ditentukan</option>
          {COGNITIVE_LEVELS.map((level) => (
            <option key={level}>{level}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="font-bold">Gambar</span>
        <select className="field mt-1" value={image ? "unggahan" : (visual?.kind ?? "")} onChange={(event) => pick(event.target.value)}>
          <option value="">Tanpa gambar</option>
          {image && <option value="unggahan">Gambar unggahan</option>}
          {VISUAL_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {VISUAL_NAMES[kind]} pecahan
            </option>
          ))}
        </select>
      </label>
      {visual && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm font-bold">
            Bagian
            <input
              type="number"
              min={2}
              max={16}
              className="field mt-1 text-base"
              value={visual.parts}
              onChange={(event) => {
                const parts = clampNumber(event.target.value, 2, 16);
                onChange({ visual: { ...visual, parts, shaded: Math.min(visual.shaded, parts) } });
              }}
            />
          </label>
          <label className="text-sm font-bold">
            Diwarnai
            <input type="number" min={0} max={visual.parts} className="field mt-1 text-base" value={visual.shaded} onChange={(event) => onChange({ visual: { ...visual, shaded: clampNumber(event.target.value, 0, visual.parts) } })} />
          </label>
        </div>
      )}
      <QuestionFigure visual={visual} image={image} className="aspect-square w-full rounded-xl bg-mist p-3" />
      <label htmlFor={`${id}-gambar`} className="brick brick-mist has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-sea">
        <ImageUp className="size-5" strokeWidth={2.5} aria-hidden />
        Unggah Gambar
        <input
          id={`${id}-gambar`}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            event.target.value = "";
          }}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm font-bold text-tomato">
          {error}
        </p>
      )}
    </div>
  );
}
