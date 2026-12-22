import { z } from "zod";
import { fail, handle, playerCredentials, readBody } from "@/lib/server/http";
import { findRoom, openQuestion } from "@/lib/server/rooms";

export const dynamic = "force-dynamic";

const schema = z.object({ ...playerCredentials, questionId: z.number().int().positive() });

/** Opens a mystery box. The question's clock runs from here until the answer is locked. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const body = await readBody(request, schema);
    const room = body && (await findRoom((await params).code));
    if (!room) return fail("Kotak ini tidak valid.");
    const result = await openQuestion(room, body);
    if (result === "session") return fail("Sesi permainan sudah berakhir.", 401);
    if (result === "busy") return fail("Jawab dulu soal yang sudah kamu buka.", 409);
    if (result === "question") return fail("Soal ini sudah selesai dikerjakan.", 409);
    return Response.json(result);
  });
}
