import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { AvatarConfig, FractionVisual } from "@/lib/types";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const questionSets = pgTable("question_sets", {
  id: serial("id").primaryKey(),
  /** Only the built-in set has a slug; it cannot be edited or removed. */
  slug: text("slug").unique("question_sets_slug_key"),
  title: text("title").notNull(),
  ownerKey: text("owner_key"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const questionImages = pgTable("question_images", {
  id: serial("id").primaryKey(),
  mime: text("mime").notNull(),
  data: bytea("data").notNull(),
});

export const questions = pgTable(
  "questions",
  {
    id: serial("id").primaryKey(),
    setId: integer("set_id")
      .notNull()
      .references(() => questionSets.id),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    options: jsonb("options").$type<string[]>().notNull(),
    correctIndex: integer("correct_index").notNull(),
    explanation: text("explanation").notNull().default(""),
    cognitive: text("cognitive"),
    visual: jsonb("visual").$type<FractionVisual>(),
    imageId: integer("image_id").references(() => questionImages.id),
    /** Editing a set archives its old questions so running rooms keep working. */
    archived: boolean("archived").notNull().default(false),
  },
  (t) => [index("questions_set_idx").on(t.setId)],
);

export const rooms = pgTable("rooms", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique("rooms_code_key"),
  setId: integer("set_id")
    .notNull()
    .references(() => questionSets.id),
  /** Frozen play order, decided when the room is created. */
  questionIds: jsonb("question_ids").$type<number[]>().notNull(),
  isPublic: boolean("is_public").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One row per run. Position columns are the live multiplayer state. */
export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    token: uuid("token").notNull().defaultRandom(),
    roomId: integer("room_id")
      .notNull()
      .references(() => rooms.id),
    device: text("device").notNull(),
    name: text("name").notNull(),
    avatar: jsonb("avatar").$type<AvatarConfig>().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    correct: integer("correct").notNull().default(0),
    answered: integer("answered").notNull().default(0),
    /** Sum of the time spent on each answered question. */
    workMs: integer("work_ms").notNull().default(0),
    x: real("x").notNull().default(0),
    y: real("y").notNull().default(0),
    z: real("z").notNull().default(0),
    heading: real("heading").notNull().default(0),
    anim: smallint("anim").notNull().default(0),
    /** Recent movement as JSON, see lib/trail.ts. */
    trail: text("trail").notNull().default(""),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("players_room_created_idx").on(t.roomId, t.createdAt)],
);

/** Created when a mystery box is opened, completed when the answer is locked. */
export const attempts = pgTable(
  "attempts",
  {
    id: serial("id").primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id),
    questionId: integer("question_id")
      .notNull()
      .references(() => questions.id),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    choice: integer("choice"),
    isCorrect: boolean("is_correct"),
    elapsedMs: integer("elapsed_ms"),
  },
  (t) => [uniqueIndex("attempts_player_question_key").on(t.playerId, t.questionId)],
);

export const roomEvents = pgTable(
  "room_events",
  {
    id: serial("id").primaryKey(),
    roomId: integer("room_id")
      .notNull()
      .references(() => rooms.id),
    playerId: uuid("player_id").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull(),
    value: integer("value").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("room_events_room_idx").on(t.roomId, t.id)],
);
