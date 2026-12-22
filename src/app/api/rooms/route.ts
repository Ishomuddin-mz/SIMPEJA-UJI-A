import { z } from "zod";
import { fail, handle, readBody } from "@/lib/server/http";
import { createRoom } from "@/lib/server/rooms";
import { listSets } from "@/lib/server/sets";

export const dynamic = "force-dynamic";

const schema = z.object({
  setId: z.number().int().positive(),
  order: z.enum(["bertahap", "berkas"]),
});

export async function POST(request: Request) {
  return handle(async () => {
    const body = await readBody(request, schema);
    // Only sets that are still listed can open new rooms.
    const set = body && (await listSets()).find((item) => item.id === body.setId);
    const room = set && (await createRoom(set.id, body.order));
    if (!room) return fail("Soal ini tidak ditemukan. Pilih soal lain.", 404);
    return Response.json({ code: room.code, title: set.title }, { status: 201 });
  });
}
