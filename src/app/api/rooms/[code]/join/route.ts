import { z } from "zod";
import { fail, handle, playerCredentials, readBody } from "@/lib/server/http";
import { findRoom, joinRoom } from "@/lib/server/rooms";
import { setTitle } from "@/lib/server/sets";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z
    .string()
    .transform((value) => value.replace(/[^\p{L}\p{M}\p{N} .'’_-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16))
    .pipe(z.string().min(1)),
  avatar: z.unknown(),
  device: z.uuid(),
  resume: z.object(playerCredentials).nullish(),
});

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const body = await readBody(request, schema);
    if (!body) return fail("Tulis namamu dulu dengan huruf atau angka.");
    const room = await findRoom((await params).code);
    if (!room) return fail("Ruang tidak ditemukan. Periksa lagi kodenya.", 404);
    return Response.json(await joinRoom(room, await setTitle(room.setId), body));
  });
}
