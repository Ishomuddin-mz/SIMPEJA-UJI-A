import type { TrackId } from "@/lib/tracks";
import { Sequencer, Synth } from "./music";

export type Sound =
  | "jump"
  | "land"
  | "bounce"
  | "boost"
  | "select"
  | "correct"
  | "wrong"
  | "save"
  | "splash"
  | "burn"
  | "knock"
  | "gate"
  | "box"
  | "finish"
  | "pop";

const loudness = (percent: number) => (percent / 100) ** 1.6;

/** Music and effects on separate volume controls. */
export class GameAudio {
  private context: AudioContext | null = null;
  private music: GainNode | null = null;
  private effects: GainNode | null = null;
  private synth: Synth | null = null;
  private sequencer: Sequencer | null = null;
  private player: HTMLAudioElement | null = null;
  private track: TrackId = "petualangan";
  private volumes = { music: 0, effects: 0 };

  /** Browsers only allow sound after a tap or key press, so this runs on the first one. */
  unlock() {
    if (this.context) {
      if (this.context.state === "suspended" && !document.hidden) void this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.context = context;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 6;
    limiter.connect(context.destination);
    this.music = context.createGain();
    this.effects = context.createGain();
    this.music.connect(limiter);
    this.effects.connect(limiter);
    this.synth = new Synth(context, this.effects);
    this.sequencer = new Sequencer(context, new Synth(context, this.music));
    this.setVolumes(this.volumes.music, this.volumes.effects);
    this.setTrack(this.track);
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  private onVisibility = () => {
    if (!this.context) return;
    if (document.hidden) {
      void this.context.suspend();
      this.player?.pause();
    } else {
      void this.context.resume();
      if (this.track === "sendiri") void this.player?.play().catch(() => undefined);
    }
  };

  setVolumes(music: number, effects: number) {
    this.volumes = { music, effects };
    if (!this.context) return;
    const now = this.context.currentTime;
    this.music?.gain.setTargetAtTime(loudness(music) * 0.9, now, 0.05);
    this.effects?.gain.setTargetAtTime(loudness(effects), now, 0.02);
  }

  setTrack(track: TrackId) {
    const same = track === this.track && this.context;
    this.track = track;
    if (!this.context || (same && track === "sendiri")) return;
    if (track === "sendiri") {
      this.sequencer?.stop();
      void this.player?.play().catch(() => undefined);
    } else {
      this.player?.pause();
      this.sequencer?.play(track);
    }
  }

  /** Plays a file from the player's own device; it is never uploaded. */
  useFile(file: File) {
    this.unlock();
    if (!this.context || !this.music) return;
    if (!this.player) {
      this.player = new Audio();
      this.player.loop = true;
      this.context.createMediaElementSource(this.player).connect(this.music);
    } else URL.revokeObjectURL(this.player.src);
    this.player.src = URL.createObjectURL(file);
    this.track = "sendiri";
    this.sequencer?.stop();
    void this.player.play().catch(() => undefined);
  }

  play(sound: Sound) {
    const { context, synth: s } = this;
    if (!context || !s || context.state !== "running" || this.volumes.effects === 0) return;
    const t = context.currentTime + 0.005;
    const chime = (notes: number[], gap: number, level: number, length = 0.5) =>
      notes.forEach((frequency, i) => {
        s.tone("triangle", frequency, t + i * gap, length, level);
        s.tone("sine", frequency * 2, t + i * gap, length * 0.6, level * 0.4);
      });
    switch (sound) {
      case "jump":
        return s.tone("square", 260, t, 0.16, 0.07, { to: 560, cutoff: 2200 });
      case "land":
        return s.tone("sine", 130, t, 0.1, 0.2, { to: 60 });
      case "bounce":
        return s.tone("sine", 180, t, 0.34, 0.3, { to: 720 });
      case "boost":
        return chime([523, 784, 1047, 1568], 0.045, 0.13, 0.25);
      case "select":
        return s.tone("triangle", 660, t, 0.08, 0.16);
      case "correct":
        return chime([523.3, 659.3, 784, 1046.5], 0.085, 0.2);
      case "wrong":
        s.tone("triangle", 330, t, 0.22, 0.2, { cutoff: 1400 });
        return s.tone("triangle", 247, t + 0.17, 0.36, 0.2, { cutoff: 1200 });
      case "save":
        return chime([784, 1175], 0.09, 0.14, 0.35);
      case "splash":
        s.noise(t, 0.5, 0.3, "lowpass", 2600, 300);
        return s.tone("sine", 320, t, 0.25, 0.14, { to: 90 });
      case "burn":
        s.noise(t, 0.6, 0.24, "bandpass", 3600, 600);
        return s.tone("sawtooth", 200, t, 0.35, 0.09, { to: 60, cutoff: 900 });
      case "knock":
        s.tone("square", 170, t, 0.16, 0.13, { to: 70, cutoff: 1200 });
        return s.noise(t, 0.07, 0.16, "bandpass", 900);
      case "gate":
        s.noise(t, 0.5, 0.1, "lowpass", 500, 160);
        return chime([392, 523.3, 659.3, 784, 1046.5], 0.1, 0.17, 0.6);
      case "box":
        for (let i = 0; i < 6; i++) s.noise(t + i * 0.07, 0.05, 0.1, "bandpass", 700 + i * 120);
        s.tone("sine", 220, t + 0.42, 0.3, 0.2, { to: 880 });
        return [659.3, 830.6, 987.8, 1318.5].forEach((frequency, i) => s.tone("triangle", frequency, t + 0.5 + i * 0.07, 0.4, 0.15));
      case "finish":
        chime([523.3, 523.3, 523.3, 698.5, 880, 784, 880, 1046.5], 0.14, 0.2, 0.55);
        return chime([1318.5, 1568, 2093], 0.05, 0.1, 1.2);
      case "pop":
        return s.tone("sine", 520, t, 0.09, 0.14, { to: 880 });
    }
  }

  dispose() {
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.sequencer?.stop();
    this.player?.pause();
    if (this.player?.src) URL.revokeObjectURL(this.player.src);
    void this.context?.close();
  }
}
