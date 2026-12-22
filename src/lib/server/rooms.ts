import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { attempts, players, questions, roomEvents, rooms } from "@/db/schema";
import { cleanAvatar } from "@/lib/avatar";
import { assignLevels } from "@/lib/levels";
import { grade } from "@/lib/text";
import { NEARBY, SAMPLE } from "@/lib/trail";
import type {
  AnswerRecord,
  AnswerResult,
  JoinResult,
  PlayerLook,
  PublicQuestion,
  RankRow,
  RankingView,
  RoomEventType,
  RoomOrder,
  SyncResult,
} from "@/lib/types";
import { closest, isOnline, isRecent, LEFT, readCrowd, reportPosition, sharedRead, type Position } from "./live";

type Room = typeof rooms.$inferSelect;
type Player = typeof players.$inferSelect;

/** No I, O, 0 or 1: children read these codes off a whiteboard. */
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Rooms never change once they exist, and every update asks for one. */
const knownRooms = sharedRead<string, Room | null>((room) => (room ? 30_000 : 0));

export function findRoom(input: string): Promise<Room | null> {
  const code = input.trim().toUpperCase();
  return knownRooms.read(code, async () => {
    const [room] = await db.select().from(rooms).where(eq(rooms.code, code)).limit(1);
    return room ?? null;
  });
}

export async function createRoom(setId: number, order: RoomOrder): Promise<Room | null> {
  const list = await db
    .select({ id: questions.id, cognitive: questions.cognitive })
    .from(questions)
    .where(and(eq(questions.setId, setId), eq(questions.archived, false)))
    .orderBy(asc(questions.position));
  if (list.length === 0) return null;
  // Array sort is stable, so questions of equal difficulty keep the file order.
  if (order === "bertahap") list.sort((a, b) => (a.cognitive ?? "C2").localeCompare(b.cognitive ?? "C2"));

  for (let attempt = 0; attempt < 10; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(5));
    const code = Array.from(bytes, (byte) => CODE_LETTERS[byte % CODE_LETTERS.length]).join("");
    const [room] = await db
      .insert(rooms)
      .values({ code, setId, questionIds: list.map((question) => question.id) })
      .onConflictDoNothing()
      .returning();
    if (room) return room;
  }
  throw new Error("could not find a free room code");
}

async function publicQuestions(ids: number[]): Promise<PublicQuestion[]> {
  const rows = await db
    .select({
      id: questions.id,
      text: questions.text,
      options: questions.options,
      visual: questions.visual,
      imageId: questions.imageId,
    })
    .from(questions)
    .where(inArray(questions.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const { imageId, ...rest } = row;
    return [{ ...rest, image: imageId ? `/api/images/${imageId}` : null }];
  });
}

async function addEvent(roomId: number, player: { id: string; name: string }, type: RoomEventType, value = 0) {
  await db.insert(roomEvents).values({ roomId, playerId: player.id, name: player.name, type, value });
}

async function freeName(room: Room, name: string, device: string): Promise<string> {
  const rows = await db
    .select({ name: players.name })
    .from(players)
    .where(
      and(
        eq(players.roomId, room.id),
        ne(players.device, device),
        room.isPublic ? gt(players.lastSeen, sql`now() - interval '1 hour'`) : undefined,
      ),
    );
  const taken = new Set(rows.map((row) => row.name.toLowerCase()));
  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${name.slice(0, 13)} ${n}`;
  return candidate;
}

interface JoinInput {
  name: string;
  avatar: unknown;
  device: string;
  resume?: { playerId: string; token: string } | null;
}

export async function joinRoom(room: Room, title: string, input: JoinInput): Promise<JoinResult> {
  const avatar = cleanAvatar(input.avatar);
  let player: Player | undefined;

  if (input.resume) {
    // Refreshing the page must not cost a pupil their progress.
    const mine = and(
      owns(room.id, input.resume.playerId, input.resume.token),
      isNull(players.finishedAt),
      gt(players.lastSeen, sql`now() - interval '3 hours'`),
    );
    player = await db.transaction(async (tx) => {
      // Time without a connection does not count towards an open question.
      await tx
        .update(attempts)
        .set({ openedAt: sql`least(now(), ${attempts.openedAt} + (now() - ${players.lastSeen}))` })
        .from(players)
        .where(and(eq(attempts.playerId, players.id), isNull(attempts.answeredAt), mine));
      const [row] = await tx.update(players).set({ avatar, anim: 0, lastSeen: sql`now()` }).where(mine).returning();
      return row;
    });
  }
  if (!player) {
    const name = await freeName(room, input.name, input.device);
    [player] = await db.insert(players).values({ roomId: room.id, device: input.device, name, avatar }).returning();
    await addEvent(room.id, player, "join");
    rankings.forget(room.id);
    await db.delete(roomEvents).where(lt(roomEvents.createdAt, sql`now() - interval '2 hours'`));
  }

  const [list, tries] = await Promise.all([
    publicQuestions(room.questionIds),
    db
      .select({
        questionId: attempts.questionId,
        choice: attempts.choice,
        correct: attempts.isCorrect,
        elapsedMs: sql<number>`coalesce(${attempts.elapsedMs}, ${sinceOpened})`,
        correctIndex: questions.correctIndex,
        explanation: questions.explanation,
      })
      .from(attempts)
      .innerJoin(questions, eq(questions.id, attempts.questionId))
      .where(eq(attempts.playerId, player.id)),
  ]);
  const open = tries.find((row) => row.choice === null);

  return {
    playerId: player.id,
    token: player.token,
    name: player.name,
    room: { code: room.code, title, isPublic: room.isPublic },
    questions: list,
    answers: tries.flatMap(({ choice, correct, ...row }) => (choice === null ? [] : [{ ...row, choice, correct: correct === true }])),
    workMs: player.workMs,
    opened: open ? { questionId: open.questionId, elapsedMs: open.elapsedMs } : null,
    serverTime: Date.now(),
  };
}

const sinceOpened = sql<number>`greatest(0, floor(extract(epoch from now() - ${attempts.openedAt}) * 1000))::int`;

const owns = (roomId: number, playerId: string, token: string) =>
  and(eq(players.id, playerId), eq(players.token, token), eq(players.roomId, roomId));

export async function leaveRoom(roomId: number, playerId: string, token: string) {
  await db.update(players).set({ anim: LEFT }).where(owns(roomId, playerId, token));
}

interface QuestionInput {
  playerId: string;
  token: string;
  questionId: number;
}

/** Opens a mystery box and starts that question's clock. Opening it again keeps the first start time. */
export async function openQuestion(room: Room, input: QuestionInput): Promise<{ elapsedMs: number } | "session" | "question" | "busy"> {
  if (!room.questionIds.includes(input.questionId)) return "question";
  return db.transaction(async (tx) => {
    const [player] = await tx
      .select({ id: players.id })
      .from(players)
      .where(owns(room.id, input.playerId, input.token))
      .for("update");
    if (!player) return "session";
    const [open] = await tx
      .select({ questionId: attempts.questionId })
      .from(attempts)
      .where(and(eq(attempts.playerId, player.id), isNull(attempts.answeredAt)));
    // One question at a time, so the clocks never overlap.
    if (open && open.questionId !== input.questionId) return "busy";
    await tx.insert(attempts).values({ playerId: player.id, questionId: input.questionId }).onConflictDoNothing();
    const [attempt] = await tx
      .select({ elapsedMs: sinceOpened })
      .from(attempts)
      .where(and(eq(attempts.playerId, player.id), eq(attempts.questionId, input.questionId), isNull(attempts.answeredAt)));
    return attempt ?? "question";
  });
}

export async function submitAnswer(room: Room, input: QuestionInput & { choice: number }): Promise<AnswerResult | "session" | "question"> {
  const index = room.questionIds.indexOf(input.questionId);
  const [question] = index < 0 ? [] : await db.select().from(questions).where(eq(questions.id, input.questionId));
  if (!question || input.choice >= question.options.length) return "question";
  const isCorrect = input.choice === question.correctIndex;
  const total = room.questionIds.length;

  const result = await db.transaction(async (tx): Promise<AnswerResult | "session" | "question"> => {
    // Locking the row keeps double taps and retries from counting twice.
    const [player] = await tx.select().from(players).where(owns(room.id, input.playerId, input.token)).for("update");
    if (!player) return "session";
    const mine = and(eq(attempts.playerId, player.id), eq(attempts.questionId, question.id));
    const record = (choice: number, correct: boolean, elapsedMs: number): AnswerRecord => ({
      questionId: question.id,
      choice,
      correct,
      correctIndex: question.correctIndex,
      explanation: question.explanation,
      elapsedMs,
    });

    const [closed] = await tx
      .update(attempts)
      .set({ choice: input.choice, isCorrect, answeredAt: sql`now()`, elapsedMs: sinceOpened })
      .where(and(mine, isNull(attempts.answeredAt)))
      .returning({ elapsedMs: attempts.elapsedMs });
    if (!closed) {
      // Already answered: repeat the first result. Never opened: refuse.
      const [first] = await tx.select().from(attempts).where(mine);
      if (!first || first.choice === null) return "question";
      return {
        answer: record(first.choice, first.isCorrect === true, first.elapsedMs ?? 0),
        finished: player.answered >= total,
        workMs: player.workMs,
      };
    }

    const elapsedMs = closed.elapsedMs ?? 0;
    const correct = player.correct + (isCorrect ? 1 : 0);
    const answered = player.answered + 1;
    const workMs = player.workMs + elapsedMs;
    const finished = answered >= total;
    await tx
      .update(players)
      .set({ correct, answered, workMs, ...(finished ? { finishedAt: sql`now()` } : {}) })
      .where(eq(players.id, player.id));

    const news: { type: RoomEventType; value: number }[] = [];
    // Wrong answers are never announced to the room.
    if (isCorrect) news.push({ type: "correct", value: index + 1 });
    if (finished) news.push({ type: "finish", value: grade(correct, total) });
    else {
      const levels = assignLevels(total);
      const ids = room.questionIds.filter((_, i) => levels[i] === levels[index]);
      const done = await tx
        .select({ id: attempts.id })
        .from(attempts)
        .where(and(eq(attempts.playerId, player.id), inArray(attempts.questionId, ids), isNotNull(attempts.answeredAt)));
      if (done.length === ids.length) news.push({ type: "level", value: levels[index] });
    }
    if (news.length) {
      await tx
        .insert(roomEvents)
        .values(news.map((item) => ({ ...item, roomId: room.id, playerId: player.id, name: player.name })));
    }
    return { answer: record(input.choice, isCorrect, elapsedMs), finished, workMs };
  });
  rankings.forget(room.id);
  return result;
}

const rankings = sharedRead<number, RankRow[]>(() => 1000);

/** Everybody, most correct answers first; less time spent answering wins a tie. */
export function roomRanking(room: Room): Promise<RankRow[]> {
  return rankings.read(room.id, async () => {
    const rows = await db
      .select({
        id: players.id,
        device: players.device,
        name: players.name,
        avatar: players.avatar,
        correct: players.correct,
        answered: players.answered,
        timeMs: players.workMs,
        finished: sql<boolean>`${players.finishedAt} is not null`,
        online: isOnline,
      })
      .from(players)
      .where(
        and(
          eq(players.roomId, room.id),
          room.isPublic
            ? and(isRecent, or(isOnline, gt(players.finishedAt, sql`now() - interval '1 hour'`)))
            : undefined,
        ),
      )
      .orderBy(desc(players.correct), asc(players.workMs), asc(players.createdAt));

    // A pupil who plays again keeps one offline row (the best) plus the live run.
    const seen = new Set<string>();
    return rows
      .filter((row) => {
        const person = `${row.device}|${row.name.toLowerCase()}`;
        if (!row.online && seen.has(person)) return false;
        seen.add(person);
        return true;
      })
      .map(({ device: _device, ...row }, i) => ({ ...row, place: i + 1, total: room.questionIds.length }));
  });
}

const LEADERS = 50;

async function rankingFor(room: Room, playerId: string): Promise<RankingView> {
  const all = await roomRanking(room);
  const shown = all.filter((row) => row.place <= LEADERS || row.id === playerId);
  return {
    // Only the three on the podium need their looks.
    rows: shown.map((row) => (row.place <= 3 ? row : { ...row, avatar: undefined })),
    total: all.length,
    online: all.filter((row) => row.online).length,
  };
}

interface SyncInput {
  playerId: string;
  token: string;
  trail: number[];
  lastEvent: number;
  ranking: boolean;
  unknown: string[];
  say?: number;
}

/** Stores this player's movement and returns what changed around them. */
export async function syncRoom(room: Room, input: SyncInput): Promise<SyncResult | null> {
  const { playerId, trail } = input;
  const [, x, y, z, heading, anim] = trail.slice(-SAMPLE);
  const name = await reportPosition({
    id: playerId,
    token: input.token,
    room_id: room.id,
    x,
    y,
    z,
    heading,
    anim: Math.min(LEFT - 1, Math.max(0, Math.round(anim))),
    trail: JSON.stringify(trail),
  });
  if (name === undefined) return null;
  if (input.say !== undefined) await addEvent(room.id, { id: playerId, name }, "say", input.say);

  const [crowd, ranking, looks] = await Promise.all([
    readCrowd(room.id),
    input.ranking ? rankingFor(room, playerId) : undefined,
    input.unknown.length > 0 ? readLooks(room.id, input.unknown) : undefined,
  ]);

  const nearby = closest(crowd.players, x, z, NEARBY, playerId);
  const present = crowd.players.some((other) => other.id === playerId);
  // Newcomers start from "now" instead of replaying old notifications.
  const first = input.lastEvent < 0;
  return {
    now: Date.now() + crowd.clock,
    nearby: nearby.map(({ id, at, trail }) => [id, at, trail]),
    others: crowd.players.length - (present ? 1 : 0),
    distant: ranking && farAway(crowd.players, nearby, playerId),
    events: first ? [] : crowd.events.filter((event) => event.id > input.lastEvent).slice(-40),
    lastEvent: Math.max(0, input.lastEvent, crowd.events[crowd.events.length - 1]?.id ?? 0),
    ranking,
    looks,
  };
}

/** Whole metres are precise enough for dots on the map. */
function farAway(crowd: Position[], nearby: Position[], playerId: string): number[] {
  const close = new Set(nearby);
  return crowd.flatMap((other) => (other.id === playerId || close.has(other) ? [] : [Math.round(other.x), Math.round(other.z)]));
}

function readLooks(roomId: number, ids: string[]): Promise<PlayerLook[]> {
  return db
    .select({ id: players.id, name: players.name, avatar: players.avatar })
    .from(players)
    .where(and(eq(players.roomId, roomId), inArray(players.id, ids)));
}

/** Best finished run per pupil across every room that used this question set. */
export async function setLeaderboard(setId: number, limit = 500): Promise<RankRow[]> {
  const best = db
    .selectDistinctOn([players.device, sql`lower(${players.name})`], {
      id: players.id,
      name: players.name,
      avatar: players.avatar,
      correct: players.correct,
      answered: players.answered,
      timeMs: players.workMs,
    })
    .from(players)
    .innerJoin(rooms, eq(rooms.id, players.roomId))
    .where(and(eq(rooms.setId, setId), isNotNull(players.finishedAt)))
    .orderBy(players.device, sql`lower(${players.name})`, desc(players.correct), asc(players.workMs))
    .as("best");
  const rows = await db
    .select()
    .from(best)
    .orderBy(desc(sql`${best.correct}::float / greatest(${best.answered}, 1)`), asc(best.timeMs))
    .limit(limit);
  return rows.map((row, i) => ({ ...row, place: i + 1, total: row.answered, finished: true, online: false }));
}
