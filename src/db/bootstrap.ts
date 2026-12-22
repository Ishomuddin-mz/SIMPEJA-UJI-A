import { and, asc, eq, notExists, or, sql } from "drizzle-orm";
import { db, type Transaction } from "@/db";
import { players, questionSets, questions, rooms } from "@/db/schema";
import { SEED_QUESTIONS, SEED_SLUG, SEED_TITLE } from "@/db/seed";
import type { FractionVisual } from "@/lib/types";

export const PUBLIC_ROOM_CODE = "UMUM";

/*
 * Creates missing tables and the built-in question set on first use, so the
 * game also starts on an empty database. Mirrors src/db/schema.ts.
 */
const STATEMENTS = [
  `create table if not exists question_sets (
    id serial primary key,
    slug text constraint question_sets_slug_key unique,
    title text not null,
    owner_key text,
    deleted_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create table if not exists question_images (
    id serial primary key,
    mime text not null,
    data bytea not null
  )`,
  `create table if not exists questions (
    id serial primary key,
    set_id integer not null constraint questions_set_id_question_sets_id_fk references question_sets(id),
    position integer not null,
    text text not null,
    options jsonb not null,
    correct_index integer not null,
    explanation text not null default '',
    cognitive text,
    visual jsonb,
    image_id integer constraint questions_image_id_question_images_id_fk references question_images(id),
    archived boolean not null default false
  )`,
  `create index if not exists questions_set_idx on questions (set_id)`,
  `create table if not exists rooms (
    id serial primary key,
    code text not null constraint rooms_code_key unique,
    set_id integer not null constraint rooms_set_id_question_sets_id_fk references question_sets(id),
    question_ids jsonb not null,
    is_public boolean not null default false,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists players (
    id uuid primary key default gen_random_uuid(),
    token uuid not null default gen_random_uuid(),
    room_id integer not null constraint players_room_id_rooms_id_fk references rooms(id),
    device text not null,
    name text not null,
    avatar jsonb not null,
    finished_at timestamptz,
    correct integer not null default 0,
    answered integer not null default 0,
    work_ms integer not null default 0,
    x real not null default 0,
    y real not null default 0,
    z real not null default 0,
    heading real not null default 0,
    anim smallint not null default 0,
    trail text not null default '',
    last_seen timestamptz not null default now(),
    created_at timestamptz not null default now()
  )`,
  // Databases from before large rooms.
  `alter table players add column if not exists trail text not null default ''`,
  `drop index if exists players_room_idx`,
  `create table if not exists attempts (
    id serial primary key,
    player_id uuid not null constraint attempts_player_id_players_id_fk references players(id),
    question_id integer not null constraint attempts_question_id_questions_id_fk references questions(id),
    opened_at timestamptz not null default now(),
    answered_at timestamptz,
    choice integer,
    is_correct boolean,
    elapsed_ms integer
  )`,
  `create unique index if not exists attempts_player_question_key on attempts (player_id, question_id)`,
  `create table if not exists room_events (
    id serial primary key,
    room_id integer not null constraint room_events_room_id_rooms_id_fk references rooms(id),
    player_id uuid not null,
    name text not null,
    type text not null,
    value integer not null default 0,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists room_events_room_idx on room_events (room_id, id)`,
  // Keep this one last: its presence means that everything above has been applied.
  `create index if not exists players_room_created_idx on players (room_id, created_at)`,
];

/** Skipping the statements avoids locking tables while people are playing. */
async function isUpToDate(tx: Transaction): Promise<boolean> {
  const { rows } = await tx.execute(
    sql`select 1 from pg_indexes where schemaname = current_schema() and indexname = 'players_room_created_idx'`,
  );
  return rows.length > 0;
}

interface Content {
  text: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  cognitive: string | null;
  visual?: FractionVisual | null;
}

/** The columns that seed.ts decides. */
const content = ({ text, options, correctIndex, explanation, cognitive, visual }: Content) => ({
  text,
  options,
  correctIndex,
  explanation,
  cognitive,
  visual: visual ?? null,
});

const fingerprint = (question: Content) => {
  const { visual, ...rest } = content(question);
  return JSON.stringify([rest, visual?.kind, visual?.parts, visual?.shaded]);
};

/**
 * Brings an existing database up to date after seed.ts has changed. Questions
 * are rewritten in place, so earlier answers and rankings stay attached to them.
 */
async function updateBuiltin(tx: Transaction, setId: number) {
  const stored = await tx.select().from(questions).where(eq(questions.setId, setId)).orderBy(asc(questions.position));
  const outdated = stored.filter((row, i) => SEED_QUESTIONS[i] && fingerprint(row) !== fingerprint(SEED_QUESTIONS[i]));
  if (outdated.length === 0) return;

  for (const row of outdated) {
    await tx.update(questions).set(content(SEED_QUESTIONS[stored.indexOf(row)])).where(eq(questions.id, row.id));
  }
  // The question numbers have to match the grid shown in the menu. Rooms that
  // already have players keep the order they started with.
  await tx
    .update(rooms)
    .set({ questionIds: stored.map((row) => row.id) })
    .where(
      and(
        eq(rooms.setId, setId),
        or(rooms.isPublic, notExists(tx.select({ id: players.id }).from(players).where(eq(players.roomId, rooms.id)))),
      ),
    );
}

async function prepare() {
  await db.transaction(async (tx) => {
    // Two requests may arrive at once on a cold start; let one of them build.
    await tx.execute(sql`select pg_advisory_xact_lock(480213)`);
    if (!(await isUpToDate(tx))) {
      for (const statement of STATEMENTS) await tx.execute(sql.raw(statement));
    }

    const [existing] = await tx
      .select({ id: questionSets.id })
      .from(questionSets)
      .where(eq(questionSets.slug, SEED_SLUG));
    if (existing) return updateBuiltin(tx, existing.id);

    const [set] = await tx
      .insert(questionSets)
      .values({ slug: SEED_SLUG, title: SEED_TITLE })
      .returning({ id: questionSets.id });
    const inserted = await tx
      .insert(questions)
      .values(SEED_QUESTIONS.map((question, position) => ({ ...content(question), position, setId: set.id })))
      .returning({ id: questions.id, position: questions.position });
    inserted.sort((a, b) => a.position - b.position);
    await tx.insert(rooms).values({
      code: PUBLIC_ROOM_CODE,
      setId: set.id,
      questionIds: inserted.map((question) => question.id),
      isPublic: true,
    });
  });
}

let ready: Promise<void> | null = null;

export function ensureDatabase(): Promise<void> {
  ready ??= prepare().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}
