import { z } from "zod";
import { PHRASES } from "@/lib/avatar";
import { fail, handle, playerCredentials, readBody } from "@/lib/server/http";
import { findRoom, syncRoom } from "@/lib/server/rooms";
import { MAX_SAMPLES, NEARBY, SAMPLE } from "@/lib/trail";

export const dynamic = "force-dynamic";

const schema = z.object({
  ...playerCredentials,
  trail: z
    .array(z.number().min(-1000).max(20_000))
    .min(SAMPLE)
    .max(SAMPLE * MAX_SAMPLES)
    .refine((list) => list.length % SAMPLE === 0),
  unknown: z.array(z.uuid()).max(NEARBY).default([]),
  lastEvent: z.number().int().min(-1),
  ranking: z.boolean(),
  say: z.number().int().min(0).max(PHRASES.length - 1).optional(),
});

/** One round trip: store my movement, receive that of others plus new notifications. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const body = await readBody(request, schema);
    if (!body) return fail("Data posisi tidak valid.");
    const room = await findRoom((await params).code);
    const result = room && (await syncRoom(room, body));
    return result ? Response.json(result) : fail("Sesi permainan sudah berakhir.", 401);
  });
}
