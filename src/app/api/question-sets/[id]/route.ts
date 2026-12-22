import { z } from "zod";
import { fail, handle, readBody } from "@/lib/server/http";
import { deleteSet, readOwnedSet, setSchema, updateSet } from "@/lib/server/sets";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const idSchema = z.coerce.number().int().positive().max(2_147_483_647);
const keySchema = z.uuid();
const NOT_OWNER = "Soal ini hanya bisa diubah dari perangkat yang membuatnya.";

async function access(request: Request, { params }: Context) {
  const id = idSchema.safeParse((await params).id);
  const key = keySchema.safeParse(request.headers.get("x-owner-key"));
  return id.success && key.success ? { id: id.data, key: key.data } : null;
}

export async function GET(request: Request, context: Context) {
  return handle(async () => {
    const allowed = await access(request, context);
    const set = allowed && (await readOwnedSet(allowed.id, allowed.key));
    return set ? Response.json(set) : fail(NOT_OWNER, 403);
  });
}

export async function PUT(request: Request, context: Context) {
  return handle(async () => {
    const id = idSchema.safeParse((await context.params).id);
    const body = await readBody(request, setSchema);
    if (!id.success || !body) return fail("Data soal belum lengkap. Periksa judul, pilihan, dan kunci jawabannya.");
    return (await updateSet(id.data, body)) ? Response.json({ id: id.data }) : fail(NOT_OWNER, 403);
  });
}

export async function DELETE(request: Request, context: Context) {
  return handle(async () => {
    const allowed = await access(request, context);
    return allowed && (await deleteSet(allowed.id, allowed.key)) ? Response.json({ ok: true }) : fail(NOT_OWNER, 403);
  });
}
