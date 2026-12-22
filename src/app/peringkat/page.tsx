import type { Metadata } from "next";
import { RankingBoard } from "@/components/ranking-board";
import { SiteHeader } from "@/components/site-header";
import { ensureDatabase } from "@/db/bootstrap";
import { findRoom, roomRanking, setLeaderboard } from "@/lib/server/rooms";
import { listSets, setTitle } from "@/lib/server/sets";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Peringkat",
  description: "Peringkat SIMPECA berdasarkan jawaban benar dan waktu mengerjakan soal.",
};

type Query = Promise<{ ruang?: string | string[]; soal?: string | string[] }>;

export default async function RankingPage({ searchParams }: { searchParams: Query }) {
  const { ruang, soal } = await searchParams;
  await ensureDatabase();
  const sets = await listSets();

  const code = typeof ruang === "string" ? ruang.trim().toUpperCase() : "";
  const room = code ? await findRoom(code) : null;
  const set = sets.find((item) => String(item.id) === soal) ?? sets[0];

  return (
    <>
      <SiteHeader current="/peringkat" />
      <main className="mx-auto max-w-5xl px-5 py-8">
        <RankingBoard
          key={room ? room.code : `soal-${set?.id}`}
          sets={sets}
          setId={room || !set ? null : set.id}
          room={room ? { code: room.code, title: await setTitle(room.setId) } : null}
          missing={code && !room ? code : null}
          initial={room ? await roomRanking(room) : set ? await setLeaderboard(set.id) : []}
        />
      </main>
    </>
  );
}
