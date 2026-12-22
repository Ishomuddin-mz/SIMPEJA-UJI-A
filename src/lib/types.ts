export const COGNITIVE_LEVELS = ["C1", "C2", "C3", "C4", "C5", "C6"] as const;
export type Cognitive = (typeof COGNITIVE_LEVELS)[number];

export const VISUAL_KINDS = ["pizza", "cokelat", "lingkaran"] as const;
export type VisualKind = (typeof VISUAL_KINDS)[number];

export interface FractionVisual {
  kind: VisualKind;
  parts: number;
  shaded: number;
}

/** A question while a teacher is still editing it. */
export interface QuestionDraft {
  text: string;
  options: string[];
  correctIndex: number | null;
  explanation: string;
  cognitive: Cognitive | null;
  visual: FractionVisual | null;
  /** Data URL for a new picture, or /api/images/:id for one that is already stored. */
  image: string | null;
}

/** What players receive: never contains the answer key. */
export interface PublicQuestion {
  id: number;
  text: string;
  options: string[];
  visual: FractionVisual | null;
  image: string | null;
}

export interface AnswerRecord {
  questionId: number;
  choice: number;
  correct: boolean;
  correctIndex: number;
  explanation: string;
  /** Time between opening the mystery box and locking the answer. */
  elapsedMs: number;
}

export interface AvatarConfig {
  skin: number;
  shirt: number;
  pants: number;
  head: number;
  face: number;
}

export interface RankRow {
  id: string;
  name: string;
  /** Position in the complete ranking, starting at 1. */
  place: number;
  /** Left out where the character itself is not shown. */
  avatar?: AvatarConfig;
  correct: number;
  answered: number;
  total: number;
  /** Total time spent answering. */
  timeMs: number;
  finished: boolean;
  online: boolean;
}

export type RoomOrder = "bertahap" | "berkas";

export interface JoinResult {
  playerId: string;
  token: string;
  name: string;
  room: { code: string; title: string; isPublic: boolean };
  questions: PublicQuestion[];
  answers: AnswerRecord[];
  /** Total time spent answering; walking between questions does not count. */
  workMs: number;
  /** A box that was opened but not answered yet. */
  opened: { questionId: number; elapsedMs: number } | null;
  serverTime: number;
}

export interface OpenResult {
  elapsedMs: number;
}

export interface AnswerResult {
  answer: AnswerRecord;
  finished: boolean;
  workMs: number;
}

export type RoomEventType = "join" | "correct" | "level" | "finish" | "say";

export interface RoomEvent {
  id: number;
  playerId: string;
  name: string;
  type: RoomEventType;
  value: number;
}

/** The ranking as sent during play: the leaders plus the player's own row. */
export interface RankingView {
  rows: RankRow[];
  /** Everyone in the ranking, including those not in `rows`. */
  total: number;
  online: number;
}

export interface PlayerLook {
  id: string;
  name: string;
  avatar: AvatarConfig;
}

export interface SyncResult {
  /** Clock that `nearby` refers to, in ms. */
  now: number;
  /** The closest players: id, when they reported, and their trail (see lib/trail.ts). */
  nearby: [id: string, at: number, trail: number[]][];
  /** Number of other players online in this room. */
  others: number;
  /** Map positions of everyone who is not nearby, as x, z pairs. Comes with the ranking. */
  distant?: number[];
  events: RoomEvent[];
  lastEvent: number;
  ranking?: RankingView;
  /** Names and looks the client asked for. */
  looks?: PlayerLook[];
}

export interface SetSummary {
  id: number;
  title: string;
  count: number;
  builtin: boolean;
  /** Created by the browser that asked for the list. */
  mine: boolean;
}

/** One row of the question grid (kisi-kisi) shown in the menu. */
export interface KisiRow {
  number: number;
  indicator: string;
  cognitive: Cognitive;
}

export interface ParsedFile {
  title: string;
  questions: QuestionDraft[];
  notes: string[];
}
