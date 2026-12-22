import { fail, handle, readBody } from "@/lib/server/http";
import { createSet, listSets, setSchema } from "@/lib/server/sets";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handle(async () => Response.json({ sets: await listSets(request.headers.get("x-owner-key")) }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const body = await readBody(request, setSchema);
    if (!body) return fail("Data soal belum lengkap. Periksa judul, pilihan, dan kunci jawabannya.");
    return Response.json({ id: await createSet(body) }, { status: 201 });
  });
}
