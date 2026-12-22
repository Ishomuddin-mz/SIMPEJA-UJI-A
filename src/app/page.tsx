import { GameApp } from "@/components/game/game-app";
import { ensureDatabase } from "@/db/bootstrap";
import { SEED_QUESTIONS, SEED_TITLE } from "@/db/seed";
import { listSets } from "@/lib/server/sets";

export const dynamic = "force-dynamic";

// Only the grid is passed on; the answer key in seed.ts must stay on the server.
const kisi = {
  title: SEED_TITLE,
  rows: SEED_QUESTIONS.map(({ indicator, cognitive }, i) => ({ number: i + 1, indicator, cognitive })),
};

export default async function HomePage({ searchParams }: { searchParams: Promise<{ ruang?: string | string[] }> }) {
  const { ruang } = await searchParams;
  const code = typeof ruang === "string" ? ruang.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) : "";
  await ensureDatabase();
  return <GameApp sets={await listSets()} kisi={kisi} initialRoom={code || null} />;
}
