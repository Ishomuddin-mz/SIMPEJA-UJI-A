import type { TrackId } from "@/lib/tracks";

/*
 * Songs are written as notes and played live by small synthesizers, so there
 * are no audio files to download or license.
 */

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function pitch(name: string): number {
  const [, letter, sign, octave] = /^([A-G])([#b]?)(\d)$/.exec(name)!;
  const note = SEMITONES[letter] + (sign === "#" ? 1 : sign === "b" ? -1 : 0) + (Number(octave) + 1) * 12;
  return 440 * 2 ** ((note - 69) / 12);
}

interface Note {
  frequency: number;
  /** Length in tokens. */
  length: number;
}

/** "E5 . G5 - | …": dots are rests, dashes hold the previous note. */
function line(text: string): (Note | null)[] {
  const notes: (Note | null)[] = [];
  let last: Note | null = null;
  for (const token of text.split(/[\s|]+/).filter(Boolean)) {
    if (token === "-") {
      if (last) last.length++;
      notes.push(null);
    } else {
      last = token === "." ? null : { frequency: pitch(token), length: 1 };
      notes.push(last);
    }
  }
  return notes;
}

const SHAPES: Record<string, number[]> = { "": [0, 4, 7], m: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], "7": [0, 4, 7, 10] };

function chords(text: string): number[][] {
  return text.split(" ").map((name) => {
    const [, root, kind] = /^([A-G][#b]?)(.*)$/.exec(name)!;
    return SHAPES[kind].map((step) => pitch(`${root}3`) * 2 ** (step / 12));
  });
}

export class Synth {
  private noiseBuffer: AudioBuffer;

  constructor(
    private context: BaseAudioContext,
    private out: AudioNode,
  ) {
    this.noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  private envelope(time: number, attack: number, length: number, level: number): GainNode {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(level, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(length, attack + 0.02));
    gain.connect(this.out);
    return gain;
  }

  tone(type: OscillatorType, frequency: number, time: number, length: number, level: number, o: { attack?: number; to?: number; cutoff?: number; detune?: number } = {}) {
    const oscillator = this.context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, time);
    if (o.to) oscillator.frequency.exponentialRampToValueAtTime(o.to, time + length);
    if (o.detune) oscillator.detune.value = o.detune;
    const gain = this.envelope(time, o.attack ?? 0.006, length, level);
    if (o.cutoff) {
      const filter = this.context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = o.cutoff;
      oscillator.connect(filter).connect(gain);
    } else oscillator.connect(gain);
    oscillator.start(time);
    oscillator.stop(time + length + 0.05);
  }

  noise(time: number, length: number, level: number, filterType: BiquadFilterType, frequency: number, to?: number) {
    const source = this.context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, time);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, time + length);
    source.connect(filter).connect(this.envelope(time, 0.002, length, level));
    source.start(time, Math.random() * 0.5);
    source.stop(time + length + 0.05);
  }

  marimba(frequency: number, time: number, level: number) {
    this.tone("sine", frequency, time, 0.5, level);
    this.tone("sine", frequency * 3.9, time, 0.09, level * 0.4);
  }

  /** Bronze bar: slightly inharmonic partials give the gamelan colour. */
  bronze(frequency: number, time: number, level: number, length: number) {
    this.tone("sine", frequency, time, length, level);
    this.tone("sine", frequency * 1.006, time, length * 0.9, level * 0.5);
    this.tone("sine", frequency * 2.74, time, length * 0.45, level * 0.32);
    this.tone("sine", frequency * 5.36, time, length * 0.16, level * 0.18);
  }

  strum(notes: number[], time: number, level: number, length = 0.34) {
    notes.forEach((frequency, i) => this.tone("triangle", frequency * 2, time + i * 0.014, length, level, { cutoff: 2600 }));
  }

  kick(time: number, level: number) {
    this.tone("sine", 140, time, 0.2, level, { to: 42, attack: 0.002 });
  }

  snare(time: number, level: number) {
    this.noise(time, 0.13, level, "bandpass", 1900);
    this.tone("triangle", 210, time, 0.08, level * 0.6, { to: 130 });
  }

  hat(time: number, level: number) {
    this.noise(time, 0.045, level, "highpass", 7800);
  }
}

interface Song {
  bpm: number;
  /** Loop length in sixteenth notes. */
  steps: number;
  play(step: number, time: number, synth: Synth, sixteenth: number): void;
}

const adventure = (() => {
  const melody = line(`
    E5 . G5 . C6 . G5 . | D5 . G5 . B5 . G5 . | C5 . E5 . A5 . G5 E5 | F5 - E5 D5 C5 - . .
    E5 . G5 . C6 . D6 . | B5 - G5 . D5 . G5 . | A5 . F5 . A5 G5 F5 E5 | D5 - - - G4 A4 B4 .
    A5 - . E5 . A5 . B5 | C6 - . A5 . F5 . . | G5 - . E5 . G5 . A5 | B5 - . G5 . D5 . .
    A5 . C6 . E6 . D6 C6 | A5 - F5 - . A5 G5 F5 | D5 F5 A5 F5 D5 F5 A5 D6 | B5 - A5 - G5 - . .`);
  const harmony = chords("C G Am F C G F G Am F C G Am F Dm G");
  return {
    bpm: 116,
    steps: 256,
    play(step, time, s) {
      const chord = harmony[Math.floor(step / 16)];
      const beat = step % 16;
      const note = step % 2 === 0 ? melody[step / 2] : null;
      if (note) {
        s.marimba(note.frequency, time, 0.26);
        if (note.length > 1) s.tone("triangle", note.frequency / 2, time, note.length * 0.24, 0.06, { attack: 0.03 });
      }
      if ([4, 6, 12, 14].includes(beat)) s.strum(chord, time, beat % 8 === 4 ? 0.06 : 0.04, 0.22);
      if ([0, 6, 8, 14].includes(beat)) s.tone("triangle", chord[beat === 8 ? 2 : 0] / 2, time, 0.3, 0.26, { cutoff: 700 });
      if (beat === 0 || beat === 8 || beat === 10) s.kick(time, 0.34);
      if (beat === 4 || beat === 12) s.snare(time, 0.12);
      if (step % 2 === 0) s.hat(time, beat % 4 === 2 ? 0.06 : 0.03);
    },
  } satisfies Song;
})();

const gamelan = (() => {
  // Slendro splits the octave into five nearly equal steps.
  const scale: Record<string, number> = { "6,": -1, "1": 0, "2": 1, "3": 2, "5": 3, "6": 4, "1'": 5 };
  const main = `3 2 3 5 6 5 3 2 3 2 3 5 2 1 2 6,  2 1 2 6, 2 1 2 3 5 6 1' 6 5 3 5 6
    1' 6 5 3 5 6 5 3 5 3 2 1 3 2 1 6,  2 3 5 3 6 5 3 2 1 2 3 5 3 2 1 6,`
    .split(/\s+/)
    .map((token) => 271 * 2 ** (scale[token] / 5));
  const drums = "D..t.D.tD.tkt.D.D.tkD..tkt.tD.tt";
  return {
    bpm: 104,
    steps: 256,
    play(step, time, s) {
      const beat = Math.floor(step / 4);
      if (step % 4 === 0) s.bronze(main[beat], time, 0.2, 0.9);
      if (step % 2 === 0) {
        const pair = beat - (beat % 2);
        s.bronze(main[pair + ((step / 2) % 2)] * 2, time, 0.055, 0.34);
      }
      if (step % 16 === 12) s.bronze(main[beat], time, 0.16, 2);
      if (step % 64 === 28 || step % 64 === 44) s.tone("sine", main[beat] / 2, time, 1.6, 0.2, { attack: 0.02 });
      if (step % 64 === 60) {
        s.tone("sine", 67.8, time, 3.4, 0.4, { attack: 0.03 });
        s.tone("sine", 68.9, time, 3.2, 0.24, { attack: 0.03 });
        s.tone("sine", 137, time, 1.8, 0.1, { attack: 0.02 });
      }
      const drum = drums[step % 32];
      if (drum === "D") s.tone("sine", 165, time, 0.22, 0.3, { to: 78, attack: 0.003 });
      if (drum === "t" || drum === "k") {
        s.tone("triangle", drum === "t" ? 390 : 300, time, 0.07, 0.13, { to: 240, attack: 0.002 });
        s.noise(time, 0.03, 0.05, "bandpass", 1500);
      }
    },
  } satisfies Song;
})();

const arcade = (() => {
  const melody = line(`
    A5 . C6 . B5 A5 . E5 | F5 . A5 . G5 F5 . C5 | E5 . G5 . C6 . B5 G5 | D5 - . B4 D5 . G5 .
    A5 . C6 . E6 D6 . C6 | A5 . F5 . A5 C6 . A5 | G5 . E5 . G5 . C6 E6 | D6 - . B5 G5 - . .
    D5 F5 A5 . D6 . C6 A5 | C6 - A5 . E5 . A5 . | G#5 . B5 . E6 . D6 B5 | C6 - - - A5 - . .
    D5 F5 A5 . D6 . E6 F6 | E6 - C6 . A5 . C6 . | B5 . G#5 . E5 . G#5 B5 | A5 - - - . . . .`);
  const harmony = chords("Am F C G Am F C G Dm Am E7 Am Dm Am E7 Am");
  return {
    bpm: 138,
    steps: 256,
    play(step, time, s, sixteenth) {
      const chord = harmony[Math.floor(step / 16)];
      const beat = step % 16;
      const note = step % 2 === 0 ? melody[step / 2] : null;
      if (note) s.tone("square", note.frequency, time, note.length * sixteenth * 1.8, 0.085, { cutoff: 5200 });
      s.tone("square", chord[step % chord.length] * 2, time, sixteenth * 0.9, 0.022, { cutoff: 3000 });
      if (step % 2 === 0) s.tone("triangle", chord[beat === 14 ? 2 : 0] / (beat % 4 === 2 ? 1 : 2), time, sixteenth * 1.7, 0.24);
      if (beat % 8 === 0 || beat === 10) s.kick(time, 0.3);
      if (beat % 8 === 4) s.snare(time, 0.13);
      if (step % 2 === 0) s.hat(time, 0.035);
    },
  } satisfies Song;
})();

const beach = (() => {
  const melody = line(`
    A5 - - G5 E5 - . . | D5 - - E5 G5 - . . | B5 - - A5 G5 - E5 . | A5 - - - . . . .
    A5 - - G5 E5 - . . | D5 - - E5 G5 - B5 . | C6 - B5 A5 G5 - E5 . | A5 - - - - - . .
    C6 - B5 A5 - G5 A5 . | B5 - A5 G5 - D5 - . | E5 - G5 - C6 - - . | . . . . G5 A5 B5 .
    C6 - B5 A5 - G5 A5 . | D6 - B5 G5 - A5 B5 . | C6 - - - - - . . | . . . . . . . .`);
  const harmony = chords("Fmaj7 G Em7 Am7 Fmaj7 G Em7 Am7 Fmaj7 G Cmaj7 Cmaj7 Fmaj7 G Cmaj7 Cmaj7");
  return {
    bpm: 88,
    steps: 256,
    play(step, time, s, sixteenth) {
      const chord = harmony[Math.floor(step / 16)];
      const beat = step % 16;
      const late = step % 4 === 2 ? time + sixteenth * 0.25 : time;
      const note = step % 2 === 0 ? melody[step / 2] : null;
      if (note) s.tone("sine", note.frequency, late, note.length * sixteenth * 2.1, 0.15, { attack: 0.03 });
      if ([0, 4, 6, 10, 12, 14].includes(beat)) s.strum(chord, late, beat % 8 === 4 ? 0.085 : 0.055, 0.5);
      if (beat === 0 || beat === 10) s.tone("sine", chord[0] / 2, time, 0.7, 0.3, { attack: 0.015 });
      if (beat === 0 || beat === 10) s.kick(time, 0.2);
      if (step % 2 === 0) s.noise(late, 0.06, beat % 8 === 4 ? 0.05 : 0.022, "highpass", 5200);
    },
  } satisfies Song;
})();

const race = (() => {
  const melody = line(`
    D5 . D5 F5 A5 . G5 F5 | F5 . D5 . Bb4 . D5 F5 | A5 . A5 C6 A5 . F5 . | G5 . E5 . G5 A5 G5 E5
    D5 . D5 F5 A5 . C6 A5 | Bb5 . A5 . F5 . D5 F5 | A5 - C6 - A5 G5 F5 . | G5 - - - E5 G5 C6 .
    D6 . A5 . F5 . A5 D6 | D6 . Bb5 . F5 . Bb5 D6 | C6 . A5 . F5 A5 C6 . | C6 . G5 . E5 G5 C6 .
    D6 . A5 . F5 . A5 D6 | G5 Bb5 D6 . C6 Bb5 A5 G5 | A5 - - - C#6 - E6 - | D6 - - - - - . .`);
  const harmony = chords("Dm Bb F C Dm Bb F C Dm Bb F C Dm Gm A Dm");
  return {
    bpm: 150,
    steps: 256,
    play(step, time, s, sixteenth) {
      const chord = harmony[Math.floor(step / 16)];
      const beat = step % 16;
      const note = step % 2 === 0 ? melody[step / 2] : null;
      if (note) {
        const length = note.length * sixteenth * 1.9;
        s.tone("sawtooth", note.frequency, time, length, 0.075, { cutoff: 3400 });
        s.tone("sawtooth", note.frequency, time, length, 0.05, { cutoff: 2600, detune: 11 });
      }
      if (step % 2 === 0) s.tone("sawtooth", chord[beat === 12 ? 2 : 0] / 2, time, sixteenth * 1.5, 0.17, { cutoff: 620 });
      if (beat % 8 === 6) s.strum(chord, time, 0.035, 0.14);
      if (beat % 4 === 0) s.kick(time, 0.34);
      if (beat % 8 === 4) s.snare(time, 0.15);
      if (beat % 4 === 2) s.hat(time, 0.07);
    },
  } satisfies Song;
})();

export const SONGS: Record<Exclude<TrackId, "sendiri">, Song> = {
  petualangan: adventure,
  gamelan,
  arcade,
  pantai: beach,
  lomba: race,
};

/** Schedules notes slightly ahead of time so the rhythm survives slow frames. */
export class Sequencer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private song: Song | null = null;
  private step = 0;
  private nextTime = 0;

  constructor(
    private context: AudioContext,
    private synth: Synth,
  ) {}

  play(id: Exclude<TrackId, "sendiri">) {
    this.stop();
    this.song = SONGS[id];
    this.step = 0;
    this.nextTime = this.context.currentTime + 0.12;
    this.timer = setInterval(() => this.fill(), 70);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.song = null;
  }

  private fill() {
    const { song, context } = this;
    if (!song || context.state !== "running") return;
    const sixteenth = 15 / song.bpm;
    if (this.nextTime < context.currentTime) this.nextTime = context.currentTime + 0.05;
    while (this.nextTime < context.currentTime + 0.3) {
      song.play(this.step, this.nextTime, this.synth, sixteenth);
      this.step = (this.step + 1) % song.steps;
      this.nextTime += sixteenth;
    }
  }
}
