import { fail, handle } from "@/lib/server/http";
import { setLeaderboard } from "@/lib/server/rooms";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handle(async () => {
    const setId = Number(new URL(request.url).searchParams.get("set"));
    if (!Number.isInteger(setId) || setId <= 0 || setId >= 2 ** 31) return fail("Pilih soal untuk melihat peringkatnya.");
    return Response.json({ ranking: await setLeaderboard(setId) });
  });
}
