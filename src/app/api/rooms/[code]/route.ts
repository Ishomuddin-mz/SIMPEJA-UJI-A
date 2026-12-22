import { fail, handle } from "@/lib/server/http";
import { findRoom, roomRanking } from "@/lib/server/rooms";
import { setTitle } from "@/lib/server/sets";

export const dynamic = "force-dynamic";

/** Room details and its live ranking, used by the menu and the classroom board. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const room = await findRoom((await params).code);
    if (!room) return fail("Ruang tidak ditemukan. Periksa lagi kodenya.", 404);
    return Response.json({
      code: room.code,
      title: await setTitle(room.setId),
      total: room.questionIds.length,
      ranking: await roomRanking(room),
    });
  });
}
