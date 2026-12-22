import { useSyncExternalStore } from "react";
import type { AnswerRecord, JoinResult, RankingView } from "@/lib/types";

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "good" | "level";
}

export interface GameState {
  phase: "menu" | "playing";
  /** The 3D world has finished building. */
  ready: boolean;
  /** WebGL is missing, so the game cannot run here. */
  unsupported: boolean;
  session: JoinResult | null;
  /** Short mission text shown when a new run begins. */
  intro: boolean;
  answers: Record<number, AnswerRecord>;
  level: number;
  /** Answering time of all finished questions. */
  workMs: number;
  /** Position of the question whose box is open but not answered yet. */
  openQuestion: number | null;
  /** performance.now() at which that question's clock began. */
  openAt: number | null;
  /** Mystery box within reach; blockedBy is a question that must be answered first. */
  prompt: { index: number; blockedBy: number | null } | null;
  opening: boolean;
  /** Question shown on the card. */
  question: number | null;
  panelOpen: boolean;
  selected: number | null;
  sending: boolean;
  sendError: string | null;
  feedback: AnswerRecord | null;
  finished: boolean;
  showResults: boolean;
  toasts: Toast[];
  ranking: RankingView;
  online: boolean;
  /** Next destination: label, metres, and direction relative to the camera. */
  goal: { text: string; distance: number; turn: number } | null;
  boosted: boolean;
}

export const INITIAL: GameState = {
  phase: "menu",
  ready: false,
  unsupported: false,
  session: null,
  intro: false,
  answers: {},
  level: 1,
  workMs: 0,
  openQuestion: null,
  openAt: null,
  prompt: null,
  opening: false,
  question: null,
  panelOpen: false,
  selected: null,
  sending: false,
  sendError: null,
  feedback: null,
  finished: false,
  showResults: false,
  toasts: [],
  ranking: { rows: [], total: 0, online: 0 },
  online: true,
  goal: null,
  boosted: false,
};

let state = INITIAL;
const listeners = new Set<() => void>();

/** Bridge between the 3D engine and the React interface. */
export const game = {
  get: () => state,
  set(patch: Partial<GameState>) {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

export function useGame<T>(select: (state: GameState) => T): T {
  return useSyncExternalStore(
    game.subscribe,
    () => select(state),
    () => select(INITIAL),
  );
}

let toastId = 0;

export function notify(text: string, tone: Toast["tone"] = "info") {
  const id = ++toastId;
  game.set({ toasts: [...state.toasts.slice(-3), { id, text, tone }] });
  setTimeout(() => game.set({ toasts: state.toasts.filter((toast) => toast.id !== id) }), tone === "info" ? 4200 : 5500);
}

export const correctCount = (s: GameState) => Object.values(s.answers).filter((answer) => answer.correct).length;
