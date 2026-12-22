import { eq } from "drizzle-orm";
import { db } from "@/db";
import { questionImages } from "@/db/schema";
import { fail, handle } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = Number((await params).id);
    const [image] = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31
      ? await db.select().from(questionImages).where(eq(questionImages.id, id))
      : [];
    if (!image) return fail("Gambar tidak ditemukan.", 404);
    return new Response(new Uint8Array(image.data), {
      headers: {
        "Content-Type": image.mime,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
