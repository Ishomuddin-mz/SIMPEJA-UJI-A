import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Transaction } from "@/db";
import { questionImages, questionSets, questions } from "@/db/schema";
import { COGNITIVE_LEVELS, VISUAL_KINDS, type Cognitive, type QuestionDraft, type SetSummary } from "@/lib/types";

const questionSchema = z
  .object({
    text: z.string().trim().min(3).max(600),
    options: z.array(z.string().trim().min(1).max(200)).min(2).max(5),
    correctIndex: z.number().int().min(0),
    explanation: z.string().trim().max(1000),
    cognitive: z.enum(COGNITIVE_LEVELS).nullable(),
    visual: z
      .object({
        kind: z.enum(VISUAL_KINDS),
        parts: z.number().int().min(2).max(16),
        shaded: z.number().int().min(0).max(16),
      })
      .refine((visual) => visual.shaded <= visual.parts)
      .nullable(),
    image: z.string().max(2_800_000).nullable(),
  })
  .refine((question) => question.correctIndex < question.options.length);

export const setSchema = z.object({
  title: z.string().trim().min(3).max(80),
  ownerKey: z.uuid(),
  questions: z.array(questionSchema).min(1).max(50),
});

type SetInput = z.infer<typeof setSchema>;

export async function listSets(ownerKey: string | null = null): Promise<SetSummary[]> {
  const rows = await db
    .select({
      id: questionSets.id,
      title: questionSets.title,
      slug: questionSets.slug,
      owner: questionSets.ownerKey,
      count: sql<number>`count(${questions.id})::int`,
    })
    .from(questionSets)
    .leftJoin(questions, and(eq(questions.setId, questionSets.id), eq(questions.archived, false)))
    .where(isNull(questionSets.deletedAt))
    .groupBy(questionSets.id)
    .orderBy(sql`${questionSets.slug} is null`, desc(questionSets.createdAt))
    .limit(200);
  return rows.map(({ slug, owner, ...row }) => ({ ...row, builtin: slug !== null, mine: owner !== null && owner === ownerKey }));
}

export async function setTitle(setId: number): Promise<string> {
  const [row] = await db.select({ title: questionSets.title }).from(questionSets).where(eq(questionSets.id, setId));
  return row?.title ?? "Soal";
}

const ownedBy = (id: number, ownerKey: string) =>
  and(eq(questionSets.id, id), eq(questionSets.ownerKey, ownerKey), isNull(questionSets.deletedAt));

/** Full set including the answer key; only for the browser that created it. */
export async function readOwnedSet(id: number, ownerKey: string): Promise<{ title: string; questions: QuestionDraft[] } | null> {
  const [set] = await db.select({ title: questionSets.title }).from(questionSets).where(ownedBy(id, ownerKey));
  if (!set) return null;
  const rows = await db
    .select()
    .from(questions)
    .where(and(eq(questions.setId, id), eq(questions.archived, false)))
    .orderBy(asc(questions.position));
  return {
    title: set.title,
    questions: rows.map((row) => ({
      text: row.text,
      options: row.options,
      correctIndex: row.correctIndex,
      explanation: row.explanation,
      cognitive: row.cognitive as Cognitive | null,
      visual: row.visual,
      image: row.imageId ? `/api/images/${row.imageId}` : null,
    })),
  };
}

async function storeImage(tx: Transaction, image: string | null): Promise<number | null> {
  if (!image) return null;
  const stored = /^\/api\/images\/(\d+)$/.exec(image);
  if (stored) {
    const [row] = await tx.select({ id: questionImages.id }).from(questionImages).where(inArray(questionImages.id, [Number(stored[1])]));
    return row?.id ?? null;
  }
  const fresh = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image);
  if (!fresh) return null;
  const [row] = await tx
    .insert(questionImages)
    .values({ mime: fresh[1], data: Buffer.from(fresh[2], "base64") })
    .returning({ id: questionImages.id });
  return row.id;
}

async function writeQuestions(tx: Transaction, setId: number, list: SetInput["questions"]) {
  for (const [position, { image, ...question }] of list.entries()) {
    const imageId = await storeImage(tx, image);
    await tx.insert(questions).values({ ...question, position, setId, imageId });
  }
}

export async function createSet(input: SetInput): Promise<number> {
  return db.transaction(async (tx) => {
    const [set] = await tx
      .insert(questionSets)
      .values({ title: input.title, ownerKey: input.ownerKey })
      .returning({ id: questionSets.id });
    await writeQuestions(tx, set.id, input.questions);
    return set.id;
  });
}

export async function updateSet(id: number, input: SetInput): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [set] = await tx
      .update(questionSets)
      .set({ title: input.title, updatedAt: sql`now()` })
      .where(ownedBy(id, input.ownerKey))
      .returning({ id: questionSets.id });
    if (!set) return false;
    await tx.update(questions).set({ archived: true }).where(eq(questions.setId, id));
    await writeQuestions(tx, id, input.questions);
    return true;
  });
}

export async function deleteSet(id: number, ownerKey: string): Promise<boolean> {
  const rows = await db
    .update(questionSets)
    .set({ deletedAt: sql`now()` })
    .where(ownedBy(id, ownerKey))
    .returning({ id: questionSets.id });
  return rows.length > 0;
}
