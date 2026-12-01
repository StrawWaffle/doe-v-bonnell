// The recorded reading (encrypted by scripts/build-audio.mjs):
// one audio file per section and a map of where each turn starts and ends in
// it. RecordedVoice plays a turn by seeking to it and stopping at its end;
// consecutive turns sit back to back in the file, so it just keeps playing
// from one to the next without seeking.

import type { ReaderSegment, Voice } from "./reader";
import { fetchEnvelope, openBytes, openWithCurrentKey } from "./unlock";

export interface AudioManifest {
  v: 1;
  files: { file: string; seconds: number }[];
  /** Turn id to [file index, start, end] in seconds. */
  turns: Record<string, [number, number, number]>;
  /** For a turn of several sentences: when each one after the first starts, and the share of the turn's letters before it. */
  sentences?: Record<string, [number, number][]>;
}

/** Sent while playing whenever the sentence being read changes; k is -1 when nothing is. */
export type SentenceEvent = CustomEvent<{ id: string; k: number }>;

/** The map, decrypted with the key the page was unlocked with; undefined if there is no recording. */
export async function loadRecording(base: string): Promise<AudioManifest | undefined> {
  const env = await fetchEnvelope(`${base}audio.enc.json`);
  if (!env) return undefined;
  try {
    const m = JSON.parse(new TextDecoder().decode(await openWithCurrentKey(env))) as AudioManifest;
    return m.v === 1 && m.files.length ? m : undefined;
  } catch {
    return undefined;
  }
}

/** A tenth of a second of silent 8 kHz mono WAV. */
function silence(): string {
  const n = 800;
  const v = new DataView(new ArrayBuffer(44 + n));
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, "data");
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([v.buffer], { type: "audio/wav" }));
}

/** How far the playhead may be from a turn's start and still count as already there. */
const SLACK = 0.3;

export class RecordedVoice extends EventTarget implements Voice {
  private readonly audio = new Audio();
  private readonly urls = new Map<number, Promise<string>>();
  private file = -1;
  private end = 0;
  private token = 0;
  private timer = 0;
  private done: (() => void) | undefined;
  private primed = false;
  private turn = "";
  private sentence = -1;

  constructor(
    private readonly manifest: AudioManifest,
    private readonly base: string,
    private readonly rate: () => number,
  ) {
    super();
    this.audio.preload = "auto";
    // Not the silence prime() plays.
    this.audio.addEventListener("ended", () => this.file >= 0 && this.finish());
  }

  has(segment: ReaderSegment) {
    return segment.id in this.manifest.turns;
  }

  /** Where each sentence of a turn starts, as a share of its letters: [0] for a turn of one sentence. */
  shares(id: string): number[] {
    return [0, ...(this.manifest.sentences?.[id] ?? []).map(([, share]) => share)];
  }

  private tellSentence(id: string, k: number) {
    if (id === this.turn && k === this.sentence) return;
    this.turn = id;
    this.sentence = k;
    this.dispatchEvent(new CustomEvent("sentence", { detail: { id, k } }));
  }

  private sentenceAt(id: string, time: number) {
    let k = 0;
    for (const [start] of this.manifest.sentences?.[id] ?? []) if (time >= start - 0.05) k++;
    return k;
  }

  /** Fetches and decrypts a section's file once; the page keeps the current and the next. */
  private url(i: number): Promise<string> {
    let u = this.urls.get(i);
    if (!u) {
      const f = this.manifest.files[i]!;
      u = fetch(`${this.base}audio/${f.file}`)
        .then((r) => {
          if (!r.ok) throw new Error(`audio ${f.file}: ${r.status}`);
          return r.arrayBuffer();
        })
        .then(openBytes)
        .then((plain) => URL.createObjectURL(new Blob([plain], { type: "audio/mp4" })));
      u.catch(() => this.urls.delete(i));
      this.urls.set(i, u);
    }
    return u;
  }

  private keepOnly(keep: number[]) {
    for (const [i, u] of this.urls) {
      if (keep.includes(i)) continue;
      this.urls.delete(i);
      void u.then(URL.revokeObjectURL, () => {});
    }
  }

  async speak(segment: ReaderSegment): Promise<void> {
    this.finish();
    const t = this.manifest.turns[segment.id];
    if (!t) return;
    const token = ++this.token;
    const [file, start, end] = t;
    const finished = new Promise<void>((resolve) => (this.done = resolve));
    try {
      if (file !== this.file) {
        this.audio.pause();
        const ready = this.urls.has(file);
        if (!ready) this.dispatchEvent(new Event("loading"));
        const src = await this.url(file);
        if (token !== this.token) return finished;
        this.keepOnly([file, file + 1]);
        this.file = file;
        this.audio.src = src;
        await new Promise((r) => this.audio.addEventListener("loadedmetadata", r, { once: true }));
        if (token !== this.token) return finished;
        this.dispatchEvent(new Event("loaded"));
      }
      if (Math.abs(this.audio.currentTime - start) > SLACK) this.audio.currentTime = start;
      this.end = end;
      this.audio.playbackRate = this.rate();
      if (this.audio.paused) await this.audio.play();
    } catch {
      this.dispatchEvent(new Event("failed"));
      this.stop();
      return finished;
    }
    // The next section's file, ready before this one runs out.
    if (file + 1 < this.manifest.files.length) void this.url(file + 1).catch(() => {});
    this.playing = segment.id;
    this.tellSentence(segment.id, this.sentenceAt(segment.id, this.audio.currentTime));
    this.watch(token);
    return finished;
  }

  private playing = "";

  private watch(token: number) {
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      if (token !== this.token) return clearInterval(this.timer);
      const t = this.audio.currentTime;
      if (t >= this.end - 0.02) return this.finish();
      this.tellSentence(this.playing, this.sentenceAt(this.playing, t));
    }, 40);
  }

  /** Ends the current turn. If the reader doesn't start another straight away, the audio stops too. */
  private finish() {
    clearInterval(this.timer);
    const done = this.done;
    this.done = undefined;
    if (!done) return;
    const token = this.token;
    done();
    setTimeout(() => {
      if (token === this.token && !this.done) this.audio.pause();
    }, 0);
  }

  /**
   * Plays a moment of silence from inside a click, so Safari lets this audio
   * element start later, once the section's file has been fetched and decrypted.
   */
  prime() {
    if (this.primed) return;
    this.primed = true;
    if (this.file >= 0) return;
    this.audio.src = silence();
    void this.audio.play().catch(() => {});
  }

  setRate() {
    this.audio.playbackRate = this.rate();
  }

  pause() {
    clearInterval(this.timer);
    this.audio.pause();
  }

  resume() {
    if (!this.done) return;
    void this.audio.play().catch(() => this.stop());
    this.watch(this.token);
  }

  stop() {
    this.token++;
    this.audio.pause();
    this.finish();
    this.tellSentence("", -1);
  }
}
