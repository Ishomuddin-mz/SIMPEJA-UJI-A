import { fail } from "@/lib/server/http";
import { ParseError, parseQuestionFile, parseQuestionText } from "@/lib/server/parser";

export const dynamic = "force-dynamic";

const MAX_BYTES = 12 * 1024 * 1024;

/** Reads a question file (or pasted text) and returns drafts for the teacher to check. Nothing is saved. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 10_000) {
    return fail("Ukuran berkas lebih dari 12 MB. Kecilkan gambarnya, lalu coba lagi.", 413);
  }
  try {
    const form = await request.formData();
    const file = form.get("file");
    const text = form.get("text");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_BYTES) return fail("Ukuran berkas lebih dari 12 MB. Kecilkan gambarnya, lalu coba lagi.", 413);
      return Response.json(parseQuestionFile(file.name, new Uint8Array(await file.arrayBuffer())));
    }
    if (typeof text === "string" && text.trim()) return Response.json(parseQuestionText(text.slice(0, 200_000)));
    return fail("Pilih berkas soal atau tempel teksnya dulu.");
  } catch (error) {
    if (error instanceof ParseError) return fail(error.message, 422);
    console.error(error);
    return fail("Berkas tidak bisa dibaca. Coba simpan ulang, lalu unggah lagi.", 422);
  }
}
