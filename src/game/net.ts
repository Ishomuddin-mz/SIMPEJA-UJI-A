import { api, ApiError } from "@/lib/api";
import { paceFor, samplingFor, SLOWEST } from "@/lib/trail";
import type { AnswerResult, JoinResult, OpenResult, SyncResult } from "@/lib/types";

interface Hooks {
  /** Movement since the last delivered update. */
  trail(now: number): number[];
  /** Everything up to this moment has reached the server. */
  delivered(until: number): void;
  /** Nearby players whose name and looks are still missing. */
  unknown(): string[];
  /** True while the player is reading instead of walking. */
  reading(): boolean;
  onSync(data: SyncResult): void;
  onOnline(online: boolean): void;
  onExpired(): void;
}

/**
 * Keeps one room in sync with plain requests, which work through every school
 * proxy. The more players there are, the less often each of them reports.
 */
export class RoomLink {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private lastEvent = -1;
  private lastRanking = -Infinity;
  private failures = 0;
  private players = 1;
  private phrase: number | undefined;

  constructor(
    private session: JoinResult,
    private hooks: Hooks,
  ) {
    window.addEventListener("pagehide", this.goodbye);
    void this.tick();
  }

  private get path() {
    return `/api/rooms/${this.session.room.code}`;
  }

  private get credentials() {
    return { playerId: this.session.playerId, token: this.session.token };
  }

  /** Milliseconds between two updates right now. */
  private get pace(): number {
    if (document.hidden) return 4000;
    if (this.players < 2) return 1000;
    return Math.min(SLOWEST, paceFor(this.players) * (this.hooks.reading() ? 2 : 1));
  }

  /** Milliseconds between two samples of the player's own trail. */
  get sampling(): number {
    return samplingFor(this.players);
  }

  /** How far in the past others are drawn, so that their next update always arrives in time. */
  get delay(): number {
    return paceFor(this.players) + this.pace + 200;
  }

  private tick = async () => {
    const started = performance.now();
    const ranking = started - this.lastRanking > Math.max(2200, paceFor(this.players) * 4);
    const say = this.phrase;
    this.phrase = undefined;
    try {
      const data = await api<SyncResult>(`${this.path}/sync`, {
        body: { ...this.credentials, trail: this.hooks.trail(started), unknown: this.hooks.unknown(), lastEvent: this.lastEvent, ranking, say },
        timeout: 8000,
      });
      if (this.stopped) return;
      this.hooks.delivered(started);
      if (ranking) this.lastRanking = started;
      this.lastEvent = data.lastEvent;
      this.players = data.others + 1;
      if (this.failures >= 3) this.hooks.onOnline(true);
      this.failures = 0;
      this.hooks.onSync(data);
    } catch (error) {
      if (this.stopped) return;
      if (error instanceof ApiError && error.status === 401) return this.hooks.onExpired();
      this.phrase ??= say;
      if (++this.failures === 3) this.hooks.onOnline(false);
    }
    // Ask for missing names right away, so newcomers do not stay invisible.
    const pause = this.failures ? Math.min(4000, 400 * this.failures) : this.hooks.unknown().length > 0 ? 100 : this.pace;
    this.timer = setTimeout(this.tick, Math.max(30, pause - (performance.now() - started)));
  };

  say(phrase: number) {
    this.phrase = phrase;
  }

  refreshRanking() {
    this.lastRanking = -Infinity;
  }

  /** Starts a question's clock on the server. */
  open(questionId: number): Promise<OpenResult> {
    return api<OpenResult>(`${this.path}/open`, { body: { ...this.credentials, questionId } });
  }

  answer(questionId: number, choice: number): Promise<AnswerResult> {
    return api<AnswerResult>(`${this.path}/answer`, { body: { ...this.credentials, questionId, choice } });
  }

  private goodbye = () => {
    navigator.sendBeacon?.(`${this.path}/leave`, new Blob([JSON.stringify(this.credentials)], { type: "application/json" }));
  };

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    window.removeEventListener("pagehide", this.goodbye);
    this.goodbye();
  }
}
