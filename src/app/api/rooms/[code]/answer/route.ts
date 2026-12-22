import { z } from "zod";
import { fail, handle, playerCredentials, readBody } from "@/lib/server/http";
import { findRoom, submitAnswer } from "@/lib/server/rooms";

export const dynamic = "force-dynamic";

const schema = z.object({
  ...playerCredentials,
  questionId: z.number().int().positive(),
  choice: z.number().int().min(0).max(4),
});

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const body = await readBody(request, schema);
    const room = body && (await findRoom((await params).code));
    if (!room) return fail("Jawaban tidak valid.");
    const result = await submitAnswer(room, body);
    if (result === "session") return fail("Sesi permainan sudah berakhir.", 401);
    if (result === "question") return fail("Buka dulu kotak misteri soal ini.", 409);
    return Response.json(result);
  });
}
