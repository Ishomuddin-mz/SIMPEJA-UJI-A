import * as THREE from "three";
import { ApiError } from "@/lib/api";
import { DEFAULT_AVATAR, PHRASES } from "@/lib/avatar";
import { assignLevels, LEVELS } from "@/lib/levels";
import { saveSession } from "@/lib/storage";
import { formatTime } from "@/lib/text";
import type { AnswerResult, AvatarConfig, JoinResult, PlayerLook, RankRow, RoomEvent, SyncResult } from "@/lib/types";
import { GameAudio } from "./audio";
import { ANIM, Avatar } from "./avatar";
import { BlockBuilder, createBrickMaterial } from "./builder";
import { Course } from "./course";
import { Decor, PODIUM } from "./decor";
import { Effects } from "./effects";
import { Environment, ScorePie } from "./environment";
import { Input, type Action } from "./input";
import { canvasTexture, createCanvas, DISPLAY_FONT, INK, loadFonts } from "./labels";
import {
  CENTER_Y,
  climbSpots,
  crossFrames,
  entrySpots,
  exitSpots,
  facing,
  HALF_GAP,
  place,
  SLICE_Y,
  sliceAt,
  sliceFrames,
  SLOTS,
  START_SPOT,
  toLocal,
  TOWER_SPOT,
  type Spot,
} from "./layout";
import { RoomLink } from "./net";
import { JUMP_SPEED, Physics, RUN_SPEED, type Body } from "./physics";
import { Overhead, Remote, type View } from "./remote";
import { getSettings, subscribeSettings } from "./settings";
import { OPENING_TIME, Station } from "./stations";
import { correctCount, game, INITIAL, notify } from "./store";
import { TrailRecorder } from "./trail";

/** Which slots a level uses, in visiting order. The tower climb always comes last. */
const SLOT_ORDER: Record<number, number[]> = { 1: [1], 2: [0, 1], 3: [0, 2, 1], 4: [0, 2, 3, 1] };
const MENU_SPOT = { t: 2, r: 99 };
const FALLS_BEFORE_BRIDGE = 3;
const SECONDS_BEFORE_LIFT = 75;

export type Shortcut = "map" | "settings" | "ranking" | "greet";

export interface MapData {
  me: { x: number; z: number; heading: number };
  others: { x: number; z: number }[];
  stations: { x: number; z: number; label: string; state: "target" | "open" | "done" | "locked" }[];
  level: number;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export class Engine {
  readonly input: Input;
  readonly audio = new GameAudio();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(55, 1, 0.3, 900);
  private brick = createBrickMaterial();
  private physics = new Physics();
  private course: Course;
  private decor: Decor;
  private environment: Environment;
  private pie: ScorePie;
  private effects: Effects;
  private avatar: Avatar;
  private overhead: Overhead;
  private blob: THREE.Mesh;
  private arrow: THREE.Mesh;
  private body: Body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true, ground: null, jumped: false, bounced: false, impact: 0 };
  private heading = 0;
  private view = { yaw: 0, pitch: 0.2, lift: 0, distance: 9, shown: 9, y: 0, touched: -Infinity, shift: 0 };

  private mode: "menu" | "play" | "down" = "menu";
  private blocked = false;
  private last = performance.now();
  /** Added to performance.now() to get a clock shared by all players. */
  private clockShift = 0;
  private downUntil = 0;

  private link: RoomLink | null = null;
  private stations: Station[] = [];
  private levels: number[] = [];
  private active: Station | null = null;
  private pad: number | null = null;
  /** Walking into a box only opens it after the player has stepped back from the last one. */
  private bump = true;
  private target: Station | null = null;
  private checkpoint: { spot: Spot; crossing: number | null } = { spot: START_SPOT, crossing: null };
  private saved = new Set<string>();
  private falls: number[] = [];
  private climbTime = 0;
  private coyote = 0;
  private stun = 0;
  private boost = 0;
  private action: { code: number; until: number } = { code: 0, until: 0 };
  private goalAt = 0;

  private trail = new TrailRecorder();
  private remotes = new Map<string, Remote>();
  private looks = new Map<string, PlayerLook>();
  private unknown: string[] = [];
  /** Map positions of players who are too far away to be drawn, as x, z pairs. */
  private distant: number[] = [];
  /** Server clock minus this device's clock. */
  private serverClock = -Infinity;
  private delay = 500;
  private announcedAt = 0;
  private champions: { avatar: Avatar; overhead: Overhead; key: string }[] = [];
  private board: { g: CanvasRenderingContext2D; texture: THREE.CanvasTexture };
  private boardKey = "";

  private frames = { count: 0, since: performance.now(), ratio: 1, max: 1 };
  private resizer: ResizeObserver;
  private unsubscribe: () => void;
  private calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  static async create(canvas: HTMLCanvasElement, avatar: AvatarConfig): Promise<Engine> {
    await loadFonts();
    return new Engine(canvas, avatar);
  }

  private constructor(
    private canvas: HTMLCanvasElement,
    config: AvatarConfig,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.environment = new Environment(this.scene);
    const statics = Array.from({ length: 7 }, () => new BlockBuilder());
    const glow = new BlockBuilder();
    this.course = new Course(statics[6], glow, this.physics, this.brick);
    this.decor = new Decor(statics, glow, this.physics, this.brick);
    for (const builder of statics) this.scene.add(builder.mesh(this.brick));
    this.scene.add(glow.mesh(new THREE.MeshBasicMaterial({ vertexColors: true }), false), this.course.group, this.decor.group);
    this.pie = new ScorePie(this.brick);
    this.scene.add(this.pie.group);
    this.effects = new Effects(this.scene);

    this.avatar = new Avatar(config);
    this.overhead = new Overhead(this.avatar);
    this.scene.add(this.avatar.root);

    this.blob = new THREE.Mesh(
      new THREE.CircleGeometry(0.52, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x0b1424, transparent: true, opacity: 0.34, depthWrite: false }),
    );
    const chevron = new THREE.Shape([[0, 0.62], [0.52, -0.1], [0.24, -0.1], [0, 0.22], [-0.24, -0.1], [-0.52, -0.1]].map(([x, y]) => new THREE.Vector2(x, y)));
    this.arrow = new THREE.Mesh(
      new THREE.ShapeGeometry(chevron).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffc81f, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.arrow.visible = false;
    this.scene.add(this.blob, this.arrow);

    const { canvas: sheet, g } = createCanvas(1024, 576);
    this.board = { g, texture: canvasTexture(sheet) };
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(18.4, 10.35), new THREE.MeshBasicMaterial({ map: this.board.texture }));
    screen.position.set(0, CENTER_Y + 6.4, -13.6);
    this.scene.add(screen);
    this.drawBoard([]);

    this.input = new Input(canvas);
    this.input.onAction = (action) => this.act(action);
    this.unsubscribe = subscribeSettings(() => this.applySettings());
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(canvas.parentElement ?? canvas);
    this.applySettings();
    this.showMenu();
    this.renderer.setAnimationLoop(this.frame);
    if (process.env.NODE_ENV !== "production") Object.assign(window, { simpeca: this });
  }

  /* ---------- Set-up ---------- */

  setAvatar(config: AvatarConfig) {
    this.avatar.setConfig(config);
  }

  /** Dialogs block movement; the world keeps running because others are in it. */
  setBlocked(blocked: boolean) {
    this.blocked = blocked;
    this.refreshInput();
  }

  private refreshInput() {
    const enabled = this.mode !== "menu" && !this.blocked;
    if (!enabled) this.input.release();
    this.input.enabled = enabled;
  }

  private applySettings() {
    const { music, effects, track, quality, layout } = getSettings();
    this.audio.setVolumes(music, effects);
    this.audio.setTrack(track);
    this.input.tapToJump = !layout.jump.shown;

    const phone = window.matchMedia("(pointer: coarse)").matches;
    const device = window.devicePixelRatio || 1;
    const max = quality === "rendah" ? 0.8 : quality === "sedang" ? 1 : Math.min(device, quality === "auto" && phone ? 1.5 : 2);
    this.environment.setShadows(quality === "rendah" ? 0 : quality === "sedang" || (quality === "auto" && phone) ? 1024 : 2048);
    this.frames = { count: 0, since: performance.now(), ratio: max, max };
    this.resize();
  }

  private resize() {
    const box = this.canvas.parentElement ?? this.canvas;
    const width = Math.max(1, box.clientWidth);
    const height = Math.max(1, box.clientHeight);
    this.renderer.setPixelRatio(this.frames.ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 64 : 55;
    this.camera.updateProjectionMatrix();
  }

  /** On "auto", trade sharpness for speed until the game runs smoothly. */
  private tuneQuality(now: number) {
    const frames = this.frames;
    frames.count++;
    const span = now - frames.since;
    if (span < 2000) return;
    const average = span / frames.count;
    frames.count = 0;
    frames.since = now;
    if (getSettings().quality !== "auto" || document.hidden || span > 4000) return;
    const next = average > 30 ? Math.max(0.6, frames.ratio * 0.82) : average < 18 ? Math.min(frames.max, frames.ratio * 1.12) : frames.ratio;
    if (average > 45 && frames.ratio <= 0.65) this.environment.setShadows(0);
    if (Math.abs(next - frames.ratio) > 0.02) {
      frames.ratio = next;
      this.resize();
    }
  }

  /* ---------- Entering and leaving rooms ---------- */

  enter(session: JoinResult) {
    this.clearRoom();
    this.audio.unlock();
    this.levels = assignLevels(session.questions.length);
    const answers = Object.fromEntries(session.answers.map((answer) => [answer.questionId, answer]));
    const { opened, workMs } = session;
    const openQuestion = opened ? session.questions.findIndex((question) => question.id === opened.questionId) : -1;
    const level = this.firstOpenLevel(answers, session);
    const fresh = session.answers.length === 0 && !opened;
    game.set({
      ...INITIAL,
      ready: true,
      phase: "playing",
      session,
      answers,
      level,
      workMs,
      intro: fresh,
      openQuestion: openQuestion < 0 ? null : openQuestion,
      openAt: opened && openQuestion >= 0 ? performance.now() - opened.elapsedMs : null,
    });

    this.clockShift = (session.serverTime % 86_400_000) - performance.now();
    this.buildStations(session);
    this.pie.setTotal(session.questions.length);
    this.pie.setScore(correctCount(game.get()));
    this.syncGates();

    const waiting = openQuestion < 0 ? null : this.stationOf(openQuestion);
    this.checkpoint = { spot: waiting?.spot ?? (level === 1 ? START_SPOT : entrySpots[level - 2]), crossing: null };
    this.mode = "play";
    this.respawn();
    if (fresh) {
      // A whole class starts at once; spread out so nobody stands inside somebody else.
      const angle = Math.random() * Math.PI * 2;
      const away = 1 + Math.random() * 4.5;
      this.body.x += Math.cos(angle) * away;
      this.body.z += Math.sin(angle) * away;
    }
    this.view.distance = 9;
    this.record(performance.now());
    this.link = new RoomLink(session, {
      trail: (now) => this.trail.read(now),
      delivered: (until) => this.trail.delivered(until),
      unknown: () => this.unknown,
      reading: () => this.blocked || game.get().panelOpen,
      onSync: (data) => this.receive(data),
      onOnline: (online) => game.set({ online }),
      onExpired: () => this.expire(),
    });
    this.refreshInput();
    if (fresh) setTimeout(() => game.set({ intro: false }), 6500);
    else notify(`Selamat datang kembali! Lanjut dari Level ${level}.`, "level");
  }

  private expire() {
    const code = game.get().session?.room.code;
    if (code) saveSession(code, null);
    this.leave();
    notify("Sesimu sudah berakhir. Silakan masuk lagi.");
  }

  leave() {
    this.clearRoom();
    game.set({ ...INITIAL, ready: true, toasts: game.get().toasts });
    this.showMenu();
  }

  private clearRoom() {
    this.link?.stop();
    this.link = null;
    for (const remote of this.remotes.values()) remote.dispose();
    this.remotes.clear();
    this.looks.clear();
    this.unknown = [];
    this.distant = [];
    this.serverClock = -Infinity;
    this.trail.reset();
    for (const station of this.stations) station.dispose();
    this.stations = [];
    this.active = this.target = null;
    this.pad = null;
    this.course.reset();
    this.saved.clear();
    this.falls = [];
    this.climbTime = this.stun = this.boost = 0;
    this.setChampions([]);
    this.drawBoard([]);
  }

  private showMenu() {
    this.mode = "menu";
    this.arrow.visible = false;
    this.pie.setTotal(6);
    this.pie.setScore(5);
    const [x, z] = place(sliceFrames[0], MENU_SPOT.t, MENU_SPOT.r);
    Object.assign(this.body, { x, y: SLICE_Y[0], z, vx: 0, vy: 0, vz: 0, grounded: true, ground: null });
    this.heading = facing(sliceFrames[0], -0.18, 1);
    this.avatar.root.visible = true;
    this.resize();
    this.refreshInput();
  }

  /* ---------- Questions ---------- */

  private buildStations(session: JoinResult) {
    for (let level = 1; level <= Math.max(...this.levels); level++) {
      const numbers = this.levels.flatMap((value, i) => (value === level ? [i] : []));
      const count = Math.min(4, numbers.length);
      SLOT_ORDER[count].forEach((slot, position) => {
        const own = numbers.filter((_, j) => Math.floor((j * count) / numbers.length) === position);
        const station = new Station(SLOTS[level - 1][slot], level, own, this.physics, this.brick);
        this.stations.push(station);
        this.scene.add(station.group);
        this.showStation(station, session);
      });
    }
  }

  private answered(index: number) {
    const { session, answers } = game.get();
    return session ? answers[session.questions[index].id] : undefined;
  }

  private nextQuestion(station: Station): number | null {
    return station.numbers.find((index) => !this.answered(index)) ?? null;
  }

  private stationOf(index: number): Station | null {
    return this.stations.find((station) => station.numbers.includes(index)) ?? null;
  }

  /** Box, open question or finished board, depending on how far the player got. */
  private showStation(station: Station, session: JoinResult) {
    const next = this.nextQuestion(station);
    if (next === null) {
      const last = station.numbers[station.numbers.length - 1];
      station.finish(session.questions[last], last + 1, this.answered(last)!);
    } else if (next === game.get().openQuestion) station.show(session.questions[next], next + 1);
    else station.seal(next + 1);
  }

  private firstOpenLevel(answers: JoinResult["answers"] | Record<number, unknown>, session: JoinResult): number {
    const index = session.questions.findIndex((question) => !(question.id in answers));
    return index < 0 ? Math.max(...this.levels) : this.levels[index];
  }

  private syncGates() {
    const { level, finished } = game.get();
    this.course.gates.forEach((gate, k) => {
      if (gate) gate.open = level > k || finished;
    });
  }

  /** Opens the box in reach. The question's clock only starts once it can be read. */
  async openBox() {
    const { active: station, link } = this;
    const { session, opening, openQuestion } = game.get();
    const index = station && this.nextQuestion(station);
    if (!station || !link || !session || index === null || opening || openQuestion !== null) return;
    game.set({ opening: true, prompt: null, intro: false });
    station.openBox();
    this.audio.play("box");
    try {
      await pause(460);
      this.effects.confetti(station.x, station.y + 1, station.z, 36);
      const [{ elapsedMs }] = await Promise.all([link.open(session.questions[index].id), pause(OPENING_TIME * 1000 - 460)]);
      if (link !== this.link) return;
      station.show(session.questions[index], index + 1);
      game.set({
        opening: false,
        openQuestion: index,
        openAt: performance.now() - elapsedMs,
        question: index,
        panelOpen: this.active === station,
        selected: null,
        feedback: null,
        sendError: null,
      });
    } catch (error) {
      if (link !== this.link) return;
      if (error instanceof ApiError && error.status === 401) return this.expire();
      game.set({ opening: false });
      station.seal(index + 1);
      notify(error instanceof Error ? error.message : "Kotak belum bisa dibuka. Coba lagi.");
    }
  }

  select(option: number) {
    const { session, question, panelOpen, feedback, sending, selected } = game.get();
    if (!session || question === null || !panelOpen || feedback || sending || option === selected) return;
    if (option >= session.questions[question].options.length) return;
    this.audio.play("select");
    this.active?.select(option);
    game.set({ selected: option, sendError: null });
  }

  async submit() {
    const { session, question, selected, sending, feedback } = game.get();
    const { link } = this;
    if (!session || !link || question === null || selected === null || sending || feedback) return;
    const station = this.stationOf(question)!;
    game.set({ sending: true, sendError: null });
    try {
      const result = await link.answer(session.questions[question].id, selected);
      if (link === this.link) this.settle(result, station, question);
    } catch (error) {
      if (link !== this.link) return;
      if (error instanceof ApiError && error.status === 401) return this.expire();
      game.set({ sending: false, sendError: `Jawaban belum terkirim. ${error instanceof Error ? error.message : ""}` });
    }
  }

  private settle({ answer, finished, workMs }: AnswerResult, station: Station, index: number) {
    const state = game.get();
    const session = state.session!;
    const answers = { ...state.answers, [answer.questionId]: answer };
    const before = state.level;
    const level = this.firstOpenLevel(answers, session);
    game.set({ answers, workMs, finished, level, sending: false, feedback: answer, panelOpen: true, question: index, openQuestion: null, openAt: null });

    station.finish(session.questions[index], index + 1, answer);
    this.audio.play(answer.correct ? "correct" : "wrong");
    if (answer.correct) {
      this.effects.confetti(this.body.x, this.body.y, this.body.z);
      this.perform(ANIM.cheer, 1600);
      this.pie.setScore(correctCount(game.get()));
    }
    this.link?.refreshRanking();
    this.syncGates();
    if (finished) {
      saveSession(session.room.code, null);
      setTimeout(() => this.audio.play("finish"), 700);
      this.effects.confetti(this.body.x, this.body.y, this.body.z, 120);
    } else if (level > before) {
      this.climbTime = 0;
      setTimeout(() => this.audio.play("gate"), 650);
      notify(`Level ${level} terbuka: ${LEVELS[level - 1].name}. Ikuti panah kuning ke gerbang.`, "level");
    }
  }

  /** Continues after the explanation: next box here, results, or back to the course. */
  proceed() {
    const { finished, session, question } = game.get();
    game.set({ feedback: null, selected: null, question: null, panelOpen: false });
    if (finished) return game.set({ showResults: true });
    const station = question === null ? null : this.stationOf(question);
    if (station && session && this.nextQuestion(station) !== null) {
      this.bump = false;
      this.showStation(station, session);
    }
  }

  /** Closing the results leads to the winners' tower the first time; after that it just closes. */
  closeResults() {
    if (this.checkpoint.spot === TOWER_SPOT) game.set({ showResults: false });
    else this.visitTower();
  }

  visitTower() {
    game.set({ showResults: false });
    this.checkpoint = { spot: TOWER_SPOT, crossing: null };
    this.respawn();
    this.effects.confetti(this.body.x, this.body.y, this.body.z - 3, 100);
  }

  /* ---------- Actions ---------- */

  private shortcut: (action: Shortcut) => void = () => undefined;

  /** Lets the interface react to keys that open its own panels. */
  onShortcut(listener: (action: Shortcut) => void) {
    this.shortcut = listener;
  }

  private act(action: Action) {
    if (action.startsWith("option")) return this.select(Number(action.slice(6)) - 1);
    if (action !== "confirm") return this.shortcut(action as Shortcut);
    const { feedback, panelOpen, selected, prompt } = game.get();
    if (feedback) this.proceed();
    else if (panelOpen && selected !== null) void this.submit();
    else if (prompt?.blockedBy === null) void this.openBox();
  }

  private perform(code: number, length: number) {
    this.action = { code, until: performance.now() + length };
  }

  gesture(code: number) {
    this.perform(code, code === ANIM.dance ? 6000 : 2600);
  }

  say(phrase: number) {
    this.link?.say(phrase);
    this.overhead.say(PHRASES[phrase]);
    this.audio.play("pop");
    if (phrase === 0) this.perform(ANIM.wave, 2200);
  }

  private animation(): number {
    const b = this.body;
    if (!b.grounded && this.mode === "play") return ANIM.air;
    if (Math.hypot(b.vx, b.vz) > 0.8) return ANIM.run;
    return performance.now() < this.action.until ? this.action.code : ANIM.stand;
  }

  /* ---------- Movement ---------- */

  /** In a crowd, whoever stands between the camera and the player would hide the player. */
  private sight(): View {
    const { x: cx, z: cz } = this.camera.position;
    const reach = Math.hypot(this.body.x - cx, this.body.z - cz) || 1;
    const ux = (this.body.x - cx) / reach;
    const uz = (this.body.z - cz) / reach;
    return {
      distance: (x, z) => Math.hypot(x - cx, z - cz),
      inTheWay: (x, z) => {
        const along = (x - cx) * ux + (z - cz) * uz;
        const aside = Math.abs((x - cx) * uz - (z - cz) * ux);
        return along > -1.5 && along < reach - 0.9 && aside < 1.5;
      },
    };
  }

  private record(now: number) {
    const { x, y, z } = this.body;
    this.trail.record(now, this.link?.sampling ?? 0, x, y, z, wrap(this.heading), this.animation());
  }

  private respawn() {
    const { spot } = this.checkpoint;
    Object.assign(this.body, { x: spot.x, y: spot.y + 0.05, z: spot.z, vx: 0, vy: 0, vz: 0, grounded: false, ground: null, jumped: false });
    this.heading = spot.yaw;
    this.view.yaw = spot.yaw + Math.PI;
    this.view.pitch = 0.2;
    this.view.y = spot.y;
    this.stun = this.boost = 0;
    this.input.clearJump();
    this.avatar.root.visible = true;
  }

  private fall(hot: boolean) {
    const b = this.body;
    this.mode = "down";
    this.downUntil = performance.now() + 850;
    this.effects.splash(b.x, Math.max(b.y, 0.4), b.z, hot);
    this.effects.shatter(b.x, Math.max(b.y, 0.4), b.z, this.avatar.colors);
    this.audio.play(hot ? "burn" : "splash");
    this.avatar.root.visible = false;

    const { crossing } = this.checkpoint;
    if (crossing === null) {
      this.climbTime += 14;
      return;
    }
    this.falls[crossing] = (this.falls[crossing] ?? 0) + 1;
    if (this.falls[crossing] >= FALLS_BEFORE_BRIDGE && this.course.showBridge(crossing)) {
      notify("Jembatan bantuan muncul di sebelah kanan. Lewat situ saja!", "level");
    }
  }

  private walk(dt: number) {
    const b = this.body;
    const { x: side, y: ahead } = this.input.move();
    const sin = Math.sin(this.view.yaw);
    const cos = Math.cos(this.view.yaw);
    const speed = RUN_SPEED * (this.boost > 0 ? 1.5 : 1);
    const wishX = (-sin * ahead + cos * side) * speed;
    const wishZ = (-cos * ahead - sin * side) * speed;
    this.stun = Math.max(0, this.stun - dt);
    this.boost = Math.max(0, this.boost - dt);

    const grip = (this.stun > 0 ? 8 : b.grounded ? 80 : 34) * dt;
    const dx = wishX - b.vx;
    const dz = wishZ - b.vz;
    const change = Math.hypot(dx, dz);
    if (change > 0) {
      const k = Math.min(1, grip / change);
      b.vx += dx * k;
      b.vz += dz * k;
    }
    if (Math.hypot(wishX, wishZ) > 0.5) {
      this.heading += wrap(Math.atan2(wishX, wishZ) - this.heading) * (1 - Math.exp(-dt * 14));
      this.action.until = 0;
    }

    this.coyote = b.grounded ? 0.1 : Math.max(0, this.coyote - dt);
    if (this.input.jump && this.coyote > 0 && !b.jumped) {
      b.vy = JUMP_SPEED;
      b.jumped = true;
      this.coyote = 0;
      this.input.clearJump();
      this.audio.play("jump");
    }

    this.physics.step(b, dt);
    if (b.bounced) this.audio.play("bounce");
    else if (b.impact > 11) {
      this.audio.play("land");
      this.effects.dust(b.x, b.y, b.z);
    }
  }

  /** Everything the character can touch: hazards, save points, boosts and question pads. */
  private touch(dt: number) {
    const b = this.body;
    const [a, r] = toLocal(crossFrames[4], b.x, b.z);
    const overLava = Math.abs(a) < HALF_GAP + 0.5 && Math.abs(r) < 60;
    if (b.y < (overLava ? 0.7 : 0.1)) return this.fall(overLava);

    for (const c of this.course.hazards) {
      if (b.y > c.y1 || b.y < c.y0 - 0.5) continue;
      const dx = b.x - c.x;
      const dz = b.z - c.z;
      const inside = c.round
        ? Math.hypot(dx, dz) < c.hx
        : Math.abs(dx * c.cos - dz * c.sin) < c.hx + 0.1 && Math.abs(dx * c.sin + dz * c.cos) < c.hz + 0.1;
      if (inside) return this.fall(true);
    }

    if (this.stun === 0) {
      for (const sweeper of this.course.sweepers) {
        const push = sweeper.hit(b);
        if (!push) continue;
        Object.assign(b, { vx: push[0] * 8, vz: push[1] * 8, vy: 5.5, grounded: false, jumped: true });
        this.stun = 0.35;
        this.audio.play("knock");
        break;
      }
    }

    for (const boost of this.course.boosts) {
      if (!boost.take(b)) continue;
      this.boost = 5;
      this.audio.play("boost");
      this.effects.dust(b.x, b.y, b.z, 12);
    }
    if (this.boost > 0 !== game.get().boosted) game.set({ boosted: this.boost > 0 });

    if (b.grounded) {
      const near = (spot: Spot) => Math.hypot(b.x - spot.x, b.z - spot.z) < 3.6 && Math.abs(b.y - spot.y) < 1.5;
      exitSpots.forEach((spot, k) => near(spot) && this.save(`keluar${k}`, spot, k));
      entrySpots.forEach((spot, k) => near(spot) && this.save(`masuk${k}`, spot, null));
      climbSpots.forEach((spot, k) => near(spot) && this.save(`panjat${k}`, spot, null));
    }

    const inside = this.stations.find((station) => station.contains(b.x, b.y, b.z)) ?? null;
    if (inside !== this.active) this.changeStation(inside);
    if (inside && b.grounded) {
      const pad = inside.padAt(b.x, b.y, b.z);
      if (pad !== null && pad !== this.pad) this.select(pad);
      this.pad = pad;
    }
    this.offerBox(inside);

    // Quietly offer a lift to anyone who cannot reach the tower station.
    const { target } = this;
    if (target?.climb && sliceAt(b.x, b.z) === target.level && !inside) {
      this.climbTime += dt;
      if (this.climbTime > SECONDS_BEFORE_LIFT && this.course.showLift(target.level - 1)) {
        notify("Lift bantuan hijau muncul di samping menara. Naik saja!", "level");
      }
    }
  }

  private changeStation(inside: Station | null) {
    const { feedback, panelOpen, openQuestion } = game.get();
    this.active = inside;
    this.pad = null;
    if (feedback) this.proceed();
    else if (panelOpen && openQuestion !== null) {
      game.set({ panelOpen: false });
      notify(`Soal ${openQuestion + 1} belum dijawab. Waktunya masih berjalan!`, "level");
    }
    if (!inside) return;
    this.checkpoint = { spot: inside.spot, crossing: null };
    if (openQuestion !== null && inside.numbers.includes(openQuestion)) game.set({ question: openQuestion, panelOpen: true });
  }

  /** Shows the "open" button near a closed box; walking into the box opens it too. */
  private offerBox(station: Station | null) {
    const { prompt, opening, openQuestion, feedback } = game.get();
    const index = station && !opening && !feedback ? this.nextQuestion(station) : null;
    const distance = station?.boxDistance(this.body.x, this.body.z) ?? Infinity;
    const next = index !== null && index !== openQuestion && distance < 5.6 ? { index, blockedBy: openQuestion } : null;
    if (next?.index !== prompt?.index || next?.blockedBy !== prompt?.blockedBy) game.set({ prompt: next, ...(next ? { intro: false } : {}) });
    if (distance > 2.7) this.bump = true;
    if (this.bump && next && next.blockedBy === null && distance < 1.85) void this.openBox();
  }

  private save(id: string, spot: Spot, crossing: number | null) {
    this.checkpoint = { spot, crossing };
    if (this.saved.has(id)) return;
    this.saved.add(id);
    if (id === "keluar0") return;
    this.audio.play("save");
    notify("Titik simpan tercapai");
  }

  /* ---------- Guidance ---------- */

  private guide(now: number) {
    const b = this.body;
    const { session, finished, openQuestion } = game.get();
    const index = openQuestion ?? (session && !finished ? session.questions.findIndex((_, i) => !this.answered(i)) : -1);
    const target = index < 0 ? null : this.stationOf(index);
    // The light beam guides from afar; up close it would only wash out the pads.
    target?.setTarget(this.active !== target);
    if (target !== this.target) {
      this.target?.setTarget(false);
      this.target = target;
      this.climbTime = 0;
    }
    if (!target) {
      this.arrow.visible = false;
      if (game.get().goal) game.set({ goal: null });
      return;
    }

    const point = this.waypoint(target);
    const dx = point.x - b.x;
    const dz = point.z - b.z;
    const distance = Math.hypot(dx, dz) || 1;
    const show = this.mode === "play" && !this.active && distance > 4;
    this.arrow.visible = show;
    if (show) {
      const reach = 1.55 + Math.sin(now * 0.006) * 0.14;
      const floor = this.physics.floorBelow(b.x, b.y, b.z);
      this.arrow.position.set(b.x + (dx / distance) * reach, Math.max(floor, b.y - 3) + 0.12, b.z + (dz / distance) * reach);
      this.arrow.rotation.y = Math.atan2(dx, dz);
    }
    if (now - this.goalAt < 180) return;
    this.goalAt = now;
    const sin = Math.sin(this.view.yaw);
    const cos = Math.cos(this.view.yaw);
    game.set({
      goal: {
        text: `${openQuestion === null ? "Cari" : "Kembali ke"} Soal ${index + 1}`,
        distance: Math.round(Math.hypot(target.x - b.x, target.z - b.z)),
        turn: Math.atan2(dx * cos - dz * sin, -dx * sin - dz * cos),
      },
    });
  }

  /** Next point on the way to a station: gate, far shore, foot of the climb, or the station itself. */
  private waypoint(target: Station): { x: number; z: number } {
    const b = this.body;
    const here = sliceAt(b.x, b.z);
    if (here === target.level) {
      const low = b.y < SLICE_Y[target.level] + 0.8;
      if (target.climb && low && Math.hypot(target.climb.x - b.x, target.climb.z - b.z) > 3) return target.climb;
      return target;
    }
    if (here < 0) {
      // Over a channel: head for the far side of the nearest crossing.
      const k = crossFrames.reduce((best, f, i) => (Math.hypot(f.x - b.x, f.z - b.z) < Math.hypot(crossFrames[best].x - b.x, crossFrames[best].z - b.z) ? i : best), 0);
      return k < target.level ? entrySpots[k] : exitSpots[k];
    }
    if (here > target.level) return entrySpots[here - 1];
    const gate = exitSpots[here];
    return Math.hypot(gate.x - b.x, gate.z - b.z) < 2.4 ? entrySpots[here] : gate;
  }

  /* ---------- Other players ---------- */

  private receive(data: SyncResult) {
    const now = performance.now();
    const { ranking } = data;
    if (ranking) {
      game.set({ ranking });
      this.setChampions(ranking.rows.filter((row) => row.answered > 0).slice(0, 3));
      this.drawBoard(ranking.rows);
    }
    if (data.distant) this.distant = data.distant;
    for (const look of data.looks ?? []) this.looks.set(look.id, look);

    // The fastest reply gives the best estimate; the slow decay follows clock drift.
    this.serverClock = Math.max(this.serverClock - 1, data.now - now);
    const nearby = new Set<string>();
    this.unknown = [];
    for (const [id, at, trail] of data.nearby) {
      const look = this.looks.get(id);
      if (!look) {
        this.unknown.push(id);
        continue;
      }
      nearby.add(id);
      let remote = this.remotes.get(id);
      if (!remote) {
        remote = new Remote(this.scene, look.name, look.avatar);
        this.remotes.set(id, remote);
      }
      remote.push(at, at - this.serverClock, trail);
    }
    for (const [id, remote] of this.remotes) {
      if (!remote.list(nearby.has(id), now)) continue;
      remote.dispose();
      this.remotes.delete(id);
    }

    const me = game.get().session?.playerId;
    for (const event of data.events) if (event.playerId !== me) this.announce(event, data.others > 20);
  }

  /** In a crowd only milestones are announced, one at a time; small news would bury them. */
  private announce({ playerId, name, type, value }: RoomEvent, crowded: boolean) {
    if (type === "say") {
      const remote = this.remotes.get(playerId);
      if (!remote?.listed) return;
      remote.overhead.say(PHRASES[value] ?? "");
      this.audio.play("pop");
      return;
    }
    const now = performance.now();
    if (crowded && (type === "join" || type === "correct" || now - this.announcedAt < 1500)) return;
    this.announcedAt = now;
    if (type === "join") notify(`${name} bergabung`);
    else if (type === "correct") notify(`${name} menjawab benar Soal ${value}`, "good");
    else if (type === "level") notify(`${name} menyelesaikan Level ${value}`, "good");
    else notify(`${name} selesai dengan nilai ${value}`, "level");
  }

  /** The three current leaders stand on the podium in the tower. */
  private setChampions(rows: RankRow[]) {
    PODIUM.forEach(([x, y, z], i) => {
      const row = rows[i];
      const key = row ? `${row.name}${JSON.stringify(row.avatar)}` : "";
      if ((this.champions[i]?.key ?? "") === key) return;
      this.champions[i]?.overhead.dispose();
      this.champions[i]?.avatar.dispose();
      delete this.champions[i];
      if (!row) return;
      const avatar = new Avatar(row.avatar ?? DEFAULT_AVATAR);
      avatar.root.position.set(x, y, z);
      this.scene.add(avatar.root);
      const overhead = new Overhead(avatar);
      overhead.setName(row.name);
      this.champions[i] = { avatar, overhead, key };
    });
  }

  private drawBoard(rows: RankRow[]) {
    const lines = rows.slice(0, 8).map((row) => [row.name, `${row.correct}/${row.total}`, row.answered ? formatTime(row.timeMs) : "-"]);
    const key = JSON.stringify(lines);
    if (key === this.boardKey) return;
    this.boardKey = key;
    const { g, texture } = this.board;
    g.fillStyle = "#f7fbff";
    g.fillRect(0, 0, 1024, 576);
    g.fillStyle = "#0f73d4";
    g.fillRect(0, 0, 1024, 92);
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillStyle = "#ffffff";
    g.font = `56px ${DISPLAY_FONT}`;
    g.fillText("Papan Peringkat", 36, 49);
    g.fillStyle = INK;
    g.font = `38px ${DISPLAY_FONT}`;
    if (lines.length === 0) g.fillText("Belum ada yang menjawab soal.", 36, 180);
    lines.forEach(([name, score, time], i) => {
      const y = 126 + i * 57;
      if (i % 2) {
        g.fillStyle = "#e3edf6";
        g.fillRect(0, y - 28, 1024, 57);
      }
      g.fillStyle = INK;
      g.textAlign = "left";
      g.fillText(String(i + 1), 36, y);
      g.fillText(name, 104, y, 520);
      g.textAlign = "right";
      g.fillText(score, 800, y);
      g.fillText(time, 988, y);
    });
    texture.needsUpdate = true;
  }

  /* ---------- Camera ---------- */

  private look(dt: number, now: number) {
    const v = this.view;
    const b = this.body;
    const turn = this.input.takeLook();
    const speed = 0.0052 * (getSettings().camera / 50);
    if (turn.x || turn.y) v.touched = now;
    v.yaw -= turn.x * speed;
    v.pitch = Math.min(1.2, Math.max(-0.2, v.pitch + turn.y * speed));
    v.distance = Math.min(17, Math.max(4, v.distance + turn.zoom));

    // Swing gently behind a running player, so one hand is enough to play.
    if (this.mode === "play" && now - v.touched > 1300 && !this.input.dragging && Math.hypot(b.vx, b.vz) > 3 && this.stun === 0) {
      const off = wrap(Math.atan2(-b.vx, -b.vz) - v.yaw);
      if (Math.abs(off) < 2.4) v.yaw += off * dt * 0.75;
    }

    v.y += (b.y - v.y) * (1 - Math.exp(-dt * (Math.abs(b.y - v.y) > 3 ? 14 : 8)));
    const fx = b.x;
    const fy = v.y + 2.1;
    const fz = b.z;
    // With a wall right behind the player, look down over it instead of squeezing in.
    let reach = this.clearance(fx, fy, fz, v.pitch);
    let lift = 0;
    for (const extra of [0.3, 0.6, 0.9]) {
      if (reach >= Math.min(6, v.distance)) break;
      const room = this.clearance(fx, fy, fz, Math.min(1.25, v.pitch + extra));
      if (room < reach + 0.5) continue;
      reach = room;
      lift = Math.min(1.25, v.pitch + extra) - v.pitch;
    }
    v.lift += (lift - v.lift) * (1 - Math.exp(-dt * 4));
    const pitch = v.pitch + v.lift;
    reach = this.clearance(fx, fy, fz, pitch);
    v.shown += (reach - v.shown) * (1 - Math.exp(-dt * (reach < v.shown ? 22 : 4)));
    const flat = Math.cos(pitch) * v.shown;
    this.camera.position.set(fx + Math.sin(v.yaw) * flat, fy + Math.sin(pitch) * v.shown, fz + Math.cos(v.yaw) * flat);
    this.camera.lookAt(fx, fy, fz);
    if (this.mode !== "down") this.avatar.root.visible = v.shown > 1.5;

    const { clientWidth: w, clientHeight: h } = this.canvas;
    v.shift += ((game.get().panelOpen ? 1 : 0) - v.shift) * (1 - Math.exp(-dt * 6));
    // Leave room for the question card at the top of the screen.
    if (v.shift > 0.01) this.camera.setViewOffset(w, h, 0, -v.shift * h * (w < h ? 0.22 : 0.13), w, h);
    else this.camera.clearViewOffset();

    const fov = (w < h ? 64 : 55) + (this.boost > 0 && !this.calm ? 8 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 6));
      this.camera.updateProjectionMatrix();
    }
  }

  /** How far the camera can back away from a point before it hits something. */
  private clearance(x: number, y: number, z: number, pitch: number): number {
    const { yaw, distance } = this.view;
    const flat = Math.cos(pitch);
    for (let d = 0.8; d < distance; d += 0.4) {
      if (this.physics.blocks(x + Math.sin(yaw) * flat * d, y + Math.sin(pitch) * d, z + Math.cos(yaw) * flat * d)) return Math.max(1, d - 0.5);
    }
    return distance;
  }

  private lookAtMenu(now: number) {
    const f = sliceFrames[0];
    const sway = this.calm ? 0 : Math.sin(now * 0.00022) * 0.55;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const tall = w < h;
    const [x, z] = place(f, MENU_SPOT.t + 2 + sway, MENU_SPOT.r + (tall ? 7.4 : 6.6));
    const [tx, tz] = place(f, MENU_SPOT.t + 0.55, MENU_SPOT.r);
    this.camera.position.set(x, SLICE_Y[0] + 1.75, z);
    this.camera.lookAt(tx, SLICE_Y[0] + (tall ? 1.6 : 2.15), tz);
    // Slide the scene aside so the character is never hidden behind the menu.
    if (tall) this.camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    else this.camera.setViewOffset(w, h, -Math.min(w * 0.17, 300), 0, w, h);
  }

  /* ---------- Main loop ---------- */

  private frame = () => {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const time = (now + this.clockShift) / 1000;

    if (this.mode === "down" && now > this.downUntil) {
      this.mode = "play";
      this.respawn();
    }

    const steps = Math.max(1, Math.ceil(dt * 60 - 0.05));
    for (let i = 1; i <= steps; i++) {
      this.course.step(time - dt + (dt * i) / steps, dt / steps);
      if (this.mode === "play") this.walk(dt / steps);
    }
    if (this.mode === "play") this.touch(dt);
    this.input.endFrame();

    const b = this.body;
    if (this.mode === "menu") {
      if (now % 9000 < 2200) this.perform(ANIM.wave, 100);
      this.lookAtMenu(now);
    } else {
      this.look(dt, now);
      this.guide(now);
    }

    this.avatar.root.position.set(b.x, b.y, b.z);
    this.avatar.root.rotation.y = this.heading;
    this.avatar.animate(dt, {
      speed: Math.hypot(b.vx, b.vz),
      air: !b.grounded && this.mode === "play",
      action: now < this.action.until ? this.action.code : 0,
    });
    this.overhead.draw();
    const floor = this.physics.floorBelow(b.x, b.y, b.z);
    this.blob.visible = floor > 0 && this.avatar.root.visible;
    this.blob.position.set(b.x, floor + 0.03, b.z);
    this.blob.scale.setScalar(Math.max(0.45, 1 - (b.y - floor) * 0.09));

    if (this.mode !== "menu") this.record(now);
    // Changes slowly, so nobody appears to jump when the room fills up.
    this.delay += ((this.link?.delay ?? 500) - this.delay) * (1 - Math.exp(-dt * 1.2));
    const shadowRange = this.remotes.size > 12 ? 14 : 34;
    const view = this.sight();
    for (const remote of this.remotes.values()) remote.draw(dt, now, this.delay, shadowRange, view);
    for (const station of this.stations) station.draw(time % 1000, dt);
    for (const champion of this.champions) champion?.avatar.animate(dt, { speed: 0, air: false, action: ANIM.cheer });
    this.course.draw(dt);
    this.decor.draw(time % 1000);
    this.effects.draw(dt);
    this.pie.draw(time % 1000, dt, this.camera.position);
    this.environment.draw(time % 1000, this.avatar.root.position);
    this.renderer.render(this.scene, this.camera);
    this.tuneQuality(now);
  };

  /** Snapshot for the map, read a few times per second. */
  mapData(): MapData {
    const { level } = game.get();
    const others = [...this.remotes.values()].filter((remote) => remote.listed).map(({ avatar }) => ({ x: avatar.root.position.x, z: avatar.root.position.z }));
    for (let i = 0; i < this.distant.length; i += 2) others.push({ x: this.distant[i], z: this.distant[i + 1] });
    return {
      me: { x: this.body.x, z: this.body.z, heading: this.heading },
      others,
      stations: this.stations.map((station) => {
        const open = this.nextQuestion(station);
        return {
          x: station.x,
          z: station.z,
          label: String((open ?? station.numbers[station.numbers.length - 1]) + 1),
          state: open === null ? "done" : station === this.target ? "target" : station.level > level ? "locked" : "open",
        };
      }),
      level,
    };
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.clearRoom();
    this.unsubscribe();
    this.resizer.disconnect();
    this.input.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
