"use client";

import { Download, Maximize } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { toggleFullscreen, useCanFullscreen } from "@/lib/screen";
import { formatTime, grade } from "@/lib/text";
import type { RankRow, SetSummary } from "@/lib/types";

interface Props {
  sets: SetSummary[];
  /** Set for the all-time ranking of one question set. */
  setId: number | null;
  /** Set for the live board of one classroom. */
  room: { code: string; title: string } | null;
  missing: string | null;
  initial: RankRow[];
}

const status = (row: RankRow) => (row.finished ? "Selesai" : row.online ? "Sedang bermain" : `Berhenti di ${row.answered} soal`);

/** Semicolons and a byte-order mark make Indonesian Excel open the file correctly. */
function downloadCsv(rows: RankRow[], name: string) {
  const cell = (value: string | number) => `"${String(value).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  const lines = [
    ["No", "Nama", "Benar", "Jumlah soal", "Nilai", "Waktu mengerjakan", "Status"],
    ...rows.map((row, i) => [i + 1, row.name, row.correct, row.total, grade(row.correct, row.total), formatTime(row.timeMs), status(row)]),
  ];
  const url = URL.createObjectURL(new Blob([`\uFEFF${lines.map((line) => line.map(cell).join(";")).join("\r\n")}`], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function RankingBoard({ sets, setId, room, missing, initial }: Props) {
  const router = useRouter();
  const canFull = useCanFullscreen();
  const [rows, setRows] = useState(initial);
  const [code, setCode] = useState("");
  const roomCode = room?.code;

  // A classroom board on a projector keeps itself up to date.
  useEffect(() => {
    if (!roomCode) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      api<{ ranking: RankRow[] }>(`/api/rooms/${roomCode}`)
        .then((data) => setRows(data.ranking))
        .catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [roomCode]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl">{room ? `Ruang ${room.code}` : "Peringkat"}</h1>
          <p className="mt-1 max-w-prose text-lg">
            {room ? `${room.title}. Papan ini memperbarui diri setiap beberapa detik.` : "Urut dari jawaban benar terbanyak, lalu waktu mengerjakan soal yang paling singkat."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {room && canFull && (
            <button type="button" className="brick" onClick={toggleFullscreen}>
              <Maximize className="size-5" strokeWidth={2.5} aria-hidden />
              Layar Penuh
            </button>
          )}
          {room && rows.length > 0 && (
            <button type="button" className="brick brick-sun" onClick={() => downloadCsv(rows, `nilai-simpeca-${room.code}.csv`)}>
              <Download className="size-5" strokeWidth={2.5} aria-hidden />
              Unduh Nilai
            </button>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-3">
        {!room && (
          <label className="block min-w-0 grow basis-64">
            <span className="block font-bold">Soal</span>
            <select className="field mt-1 font-bold" value={setId ?? ""} onChange={(event) => router.push(`/peringkat?soal=${event.target.value}`)}>
              {sets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (code) router.push(`/peringkat?ruang=${code}`);
          }}
        >
          <label className="block">
            <span className="block font-bold">Lihat ruang lain</span>
            <input className="field mt-1 w-36 font-display text-xl tracking-widest uppercase" value={code} placeholder="KODE" maxLength={6} autoComplete="off" onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
          </label>
          <button type="submit" className="brick brick-sea" disabled={code.length < 4}>
            Buka
          </button>
        </form>
      </div>
      {missing && (
        <p role="alert" className="mt-3 font-bold text-tomato">
          Ruang {missing} tidak ditemukan. Periksa lagi kodenya.
        </p>
      )}

      {rows.length === 0 ? (
        <p className="plate mt-6 p-6 pb-8 text-lg">{room ? "Belum ada yang masuk ke ruang ini. Bagikan kodenya ke murid-muridmu." : "Belum ada yang menyelesaikan soal ini. Jadilah yang pertama!"}</p>
      ) : (
        <div className="plate mt-6 overflow-x-auto px-4 pt-2 pb-5">
          <table className="w-full border-collapse text-lg tabular-nums">
            <thead>
              <tr className="border-b-2 border-line text-left text-base text-ink-soft [&>th]:px-2 [&>th]:py-2">
                <th scope="col">No</th>
                <th scope="col">Nama</th>
                <th scope="col" className="text-right">
                  Benar
                </th>
                <th scope="col" className="text-right">
                  Nilai
                </th>
                <th scope="col" className="text-right">
                  Waktu
                </th>
                {room && (
                  <th scope="col" className="max-sm:hidden">
                    Status
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.id} className={`border-b border-line last:border-0 [&>td]:px-2 [&>td]:py-2.5 ${i < 3 && row.answered > 0 ? "font-bold" : ""}`}>
                  <td>
                    <span className={`grid size-8 place-items-center rounded-lg font-display font-normal ${i < 3 && row.answered > 0 ? ["bg-sun", "bg-[#c9d3dc]", "bg-[#e2a878]"][i] : ""}`}>{i + 1}</span>
                  </td>
                  <td>{row.name}</td>
                  <td className="text-right">
                    {row.correct}/{row.total}
                  </td>
                  <td className="text-right">{grade(row.correct, row.total)}</td>
                  <td className="text-right">{row.answered ? formatTime(row.timeMs) : "-"}</td>
                  {room && <td className="text-base font-normal text-ink-soft max-sm:hidden">{status(row)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
