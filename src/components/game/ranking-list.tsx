"use client";

import { Modal } from "@/components/modal";
import { useGame } from "@/game/store";
import { formatTime, grade } from "@/lib/text";

/** Top five plus the player's own row, always visible while playing. */
export function LiveRanking() {
  const { rows, online } = useGame((s) => s.ranking);
  const me = useGame((s) => s.session?.playerId);
  if (rows.length === 0) return null;
  return (
    <section className="hud w-56 p-2" aria-label="Peringkat ruang">
      <div className="flex items-baseline justify-between px-1.5 pb-1">
        <h2 className="text-lg">Peringkat</h2>
        <p className="text-sm text-white/80">{online} pemain</p>
      </div>
      <ol>
        {rows
          .filter((row) => row.place <= 5 || row.id === me)
          .map((row) => (
            <li key={row.id} className={`flex items-baseline gap-2 rounded-lg px-1.5 py-0.5 tabular-nums ${row.id === me ? "bg-sun text-ink" : ""}`}>
              <span className="min-w-4 font-display">{row.place}</span>
              <span className="min-w-0 grow truncate font-bold">{row.name}</span>
              <span className="font-display">{row.correct}</span>
              <span className="w-11 text-right text-sm">{row.answered ? formatTime(row.timeMs) : "-"}</span>
            </li>
          ))}
      </ol>
    </section>
  );
}

export function RankingDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Peringkat ruang" onClose={onClose} width="38rem">
      <RankingTable />
    </Modal>
  );
}

/** The leaders and the player's own row. Updates by itself while it is open. */
export function RankingTable() {
  const { rows, total, online } = useGame((s) => s.ranking);
  const session = useGame((s) => s.session);
  return (
    <>
      <p className="text-ink-soft">
        Jawaban benar terbanyak berada di atas. Jika sama, waktu mengerjakan soal yang lebih singkat menang.
        {session && !session.room.isPublic && (
          <>
            {" "}
            Kode ruang: <b className="text-ink">{session.room.code}</b>
          </>
        )}
      </p>
      {rows.length > 0 && (
        <p className="mt-2 font-bold">
          {total} pemain, {online} sedang bermain.
          {total > rows.length && " Yang tampil adalah peringkat teratas dan posisimu."}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="mt-4 font-bold">Belum ada yang bermain.</p>
      ) : (
        <table className="mt-4 w-full border-collapse tabular-nums">
          <thead>
            <tr className="border-b-2 border-line text-left text-ink-soft [&>th]:py-1.5 [&>th]:font-bold">
              <th scope="col" className="w-10">
                No
              </th>
              <th scope="col">Nama</th>
              <th scope="col" className="text-right">
                Benar
              </th>
              <th scope="col" className="text-right max-sm:hidden">
                Nilai
              </th>
              <th scope="col" className="text-right">
                Waktu
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={`border-b border-line [&>td]:py-2 ${row.id === session?.playerId ? "bg-sun/35" : ""}`}>
                <td className="pl-1 font-display text-lg">{row.place}</td>
                <td className="font-bold">
                  {row.name}
                  {!row.finished && <span className="ml-2 text-sm font-normal text-ink-soft">{row.online ? "bermain" : "keluar"}</span>}
                </td>
                <td className="text-right">
                  {row.correct}/{row.total}
                </td>
                <td className="text-right max-sm:hidden">{grade(row.correct, row.total)}</td>
                <td className="pr-1 text-right">{row.answered ? formatTime(row.timeMs) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
