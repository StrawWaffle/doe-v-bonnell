// The reading position in the transcript, kept apart from how it is shown or
// spoken.
//
//   Reader   knows the ordered segments, the current one, moves next/prev,
//            marks the current segment in the page, and plays them through a
//            Voice one turn at a time.
//   Voice    speaks one segment. Anything that can say a segment and stop can
//            be a Voice (Web Speech API, recorded files, a server).
//   VoiceMap picks voice settings per speaker, so the Court, each attorney
//            and each witness can sound different.

import type { Kind, Speaker } from "../lib/transcript";

export interface ReaderSegment {
  id: string;
  index: number;
  kind: Kind;
  speaker: Speaker;
  qa?: "Q" | "A";
  /** Clean text for speech: no page:line refs; withheld spans read as their label. */
  text: string;
  start: string;
  end: string;
}

export interface Voice {
  /** Resolves when the segment has been spoken, or when stop() ends it. */
  speak(segment: ReaderSegment): Promise<void>;
  stop(): void;
  /** Optional: hold the current segment and carry on from the same place on resume(). */
  pause?(): void;
  resume?(): void;
}

export interface VoiceSettings {
  /** A voice the Voice understands, e.g. a SpeechSynthesisVoice name. */
  voice?: string;
  lang?: string;
  rate?: number;
  pitch?: number;
}

/** Hook: which voice settings to use for a speaker. Return undefined for the default. */
export type VoiceMap = (speaker: Speaker, segment: ReaderSegment) => VoiceSettings | undefined;

/** Segment kinds read aloud. BY lines repeat what the turn labels already say. */
export const SPOKEN: ReadonlySet<Kind> = new Set<Kind>(["speech", "qa", "note", "heading", "unknown"]);

export const speakable = (s: ReaderSegment) => SPOKEN.has(s.kind) && s.text !== "";

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export type ReaderState = "idle" | "playing" | "paused";

export class Reader extends EventTarget {
  private pos = -1;
  private run = 0;
  private _state: ReaderState = "idle";

  constructor(
    readonly segments: readonly ReaderSegment[],
    private readonly elementFor: (segment: ReaderSegment) => HTMLElement | null,
    private readonly currentClass = "current",
  ) {
    super();
  }

  get index() {
    return this.pos;
  }

  get current(): ReaderSegment | undefined {
    return this.segments[this.pos];
  }

  get state() {
    return this._state;
  }

  get isPlaying() {
    return this._state === "playing";
  }

  private setState(s: ReaderState) {
    if (this._state === s) return;
    this._state = s;
    this.dispatchEvent(new CustomEvent("state", { detail: s }));
  }

  indexOf(id: string) {
    return this.segments.findIndex((s) => s.id === id);
  }

  goTo(target: number | string, scroll = true) {
    const i = typeof target === "string" ? this.indexOf(target) : target;
    if (i < 0 || i >= this.segments.length) return this.current;
    if (i !== this.pos) {
      const before = this.current && this.elementFor(this.current);
      before?.classList.remove(this.currentClass);
      before?.removeAttribute("aria-current");
      this.pos = i;
      const el = this.elementFor(this.segments[i]!);
      el?.classList.add(this.currentClass);
      el?.setAttribute("aria-current", "step");
      this.dispatchEvent(new CustomEvent("change", { detail: this.current }));
    }
    if (scroll) this.elementFor(this.segments[i]!)?.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    return this.current;
  }

  /** Moves to the next segment that passes `filter`. */
  next(filter: (s: ReaderSegment) => boolean = speakable) {
    for (let i = this.pos + 1; i < this.segments.length; i++) if (filter(this.segments[i]!)) return this.goTo(i);
    return undefined;
  }

  prev(filter: (s: ReaderSegment) => boolean = speakable) {
    for (let i = this.pos - 1; i >= 0; i--) if (filter(this.segments[i]!)) return this.goTo(i);
    return undefined;
  }

  /**
   * Reads turn by turn from the current segment (or `from`) until the end or
   * stop(). Starting a new play() ends the previous one.
   */
  async play(voice: Voice, from?: number | string, filter: (s: ReaderSegment) => boolean = speakable) {
    const run = ++this.run;
    voice.stop();
    if (from !== undefined) this.goTo(from);
    if (!this.current || !filter(this.current)) this.next(filter);
    this.setState("playing");
    while (run === this.run && this.current) {
      await voice.speak(this.current);
      if (run !== this.run) return;
      if (!this.next(filter)) break;
    }
    if (run === this.run) this.setState("idle");
  }

  pause(voice: Voice) {
    if (this._state !== "playing") return;
    if (voice.pause) {
      voice.pause();
      this.setState("paused");
    } else this.stop(voice);
  }

  resume(voice: Voice) {
    if (this._state !== "paused") return;
    this.setState("playing");
    voice.resume?.();
  }

  stop(voice?: Voice) {
    this.run++;
    voice?.stop();
    this.setState("idle");
  }

  /** While playing, jumps to the next/previous turn and carries on reading from there. */
  skip(voice: Voice, direction: 1 | -1) {
    const target = direction === 1 ? this.nextIndex() : this.prevIndex();
    if (target === undefined) return;
    if (this._state === "idle") this.goTo(target);
    else void this.play(voice, target);
  }

  private nextIndex() {
    for (let i = this.pos + 1; i < this.segments.length; i++) if (speakable(this.segments[i]!)) return i;
    return undefined;
  }

  private prevIndex() {
    for (let i = this.pos - 1; i >= 0; i--) if (speakable(this.segments[i]!)) return i;
    return undefined;
  }
}

// ------------------------------------------------------------- Web Speech

/** Splits a long turn into sentence-sized chunks: Chrome cuts off utterances after about 15 seconds. */
export function chunks(text: string, max = 220): string[] {
  if (text.length <= max) return [text];
  const sentences = text.match(/[^.!?]+(?:[.!?]+["”')\]]*|$)\s*/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (s.length > max) {
      // A run-on sentence: split at commas or dashes, then hard at spaces.
      if (cur) out.push(cur), (cur = "");
      let rest = s;
      while (rest.length > max) {
        const cut = Math.max(rest.lastIndexOf(", ", max), rest.lastIndexOf(" -- ", max), rest.lastIndexOf(" ", max));
        const at = cut > max / 3 ? cut + 1 : max;
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at);
      }
      cur = rest.trim();
      continue;
    }
    if ((cur + " " + s).trim().length > max && cur) {
      out.push(cur);
      cur = s;
    } else cur = (cur + " " + s).trim();
  }
  if (cur) out.push(cur);
  return out;
}

/** What is said before a turn when announcing speakers. */
export function announcement(s: ReaderSegment): string {
  if (s.kind === "note" || s.kind === "heading") return "";
  if (s.kind === "unknown") return "Unknown speaker.";
  return s.qa === "Q" ? `${s.speaker.name}, question.` : s.qa === "A" ? `${s.speaker.name}, answer.` : `${s.speaker.name}.`;
}

export const speechSupported = () => typeof window !== "undefined" && !!window.speechSynthesis && typeof SpeechSynthesisUtterance === "function";

/** Fixed order speakers get voices in, so each keeps the same voice. */
const VOICE_ORDER = ["court", "lage", "brettler", "bonnell", "pena", "peters", "deputy", "reporter", "unknown", "none"];

/** Pitch/rate fallback when the browser has only one voice. */
const FALLBACK: Record<string, VoiceSettings> = {
  court: { pitch: 0.95 },
  lage: { pitch: 1.15 },
  brettler: { pitch: 0.8 },
  bonnell: { pitch: 1.05, rate: 1.05 },
  pena: { pitch: 0.85, rate: 0.95 },
  peters: { pitch: 1.3 },
  deputy: { pitch: 1.1 },
  reporter: { pitch: 1.1 },
  none: { pitch: 1, rate: 1.05 },
  unknown: { pitch: 1 },
};

/**
 * Default VoiceMap: gives each speaker a different English voice when the
 * browser has several, in a fixed order, and always varies pitch as well.
 * Narration (notes, headings) gets the first voice.
 */
export function makeVoiceMap(voices: readonly SpeechSynthesisVoice[]): VoiceMap {
  const english = voices.filter((v) => /^en(-|_|$)/i.test(v.lang));
  const pool = (english.length ? english : voices).slice().sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name));
  return (speaker) => {
    const i = Math.max(0, VOICE_ORDER.indexOf(speaker.key));
    const base = FALLBACK[speaker.key] ?? {};
    if (pool.length < 2) return { ...base, lang: "en-US" };
    const v = pool[speaker.key === "none" ? 0 : i % pool.length]!;
    return { voice: v.name, lang: v.lang, pitch: pool.length >= 4 ? 1 : base.pitch, rate: base.rate };
  };
}

export interface WebSpeechOptions {
  rate: () => number;
  announce: () => boolean;
}

/** Voice on the browser's built-in speech synthesis. Speaks a turn chunk by chunk. */
export class WebSpeechVoice implements Voice {
  private map: VoiceMap = makeVoiceMap([]);
  private token = 0;
  private queue: string[] = [];
  private at = 0;
  private settings: VoiceSettings = {};
  private done: (() => void) | undefined;
  private paused = false;

  constructor(
    private readonly opts: WebSpeechOptions,
    map?: VoiceMap,
  ) {
    const synth = window.speechSynthesis;
    const load = () => {
      if (!map) this.map = makeVoiceMap(synth.getVoices());
    };
    if (map) this.map = map;
    load();
    synth.addEventListener?.("voiceschanged", load);
  }

  speak(segment: ReaderSegment): Promise<void> {
    this.finish();
    const intro = this.opts.announce() ? announcement(segment) : "";
    this.queue = [...(intro ? [intro] : []), ...chunks(segment.text)];
    this.at = 0;
    this.paused = false;
    this.settings = this.map(segment.speaker, segment) ?? {};
    return new Promise((resolve) => {
      this.done = resolve;
      this.next(++this.token);
    });
  }

  private next(token: number) {
    if (token !== this.token || this.paused) return;
    if (this.at >= this.queue.length) return this.finish();
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(this.queue[this.at]!);
    const s = this.settings;
    if (s.voice) {
      const v = synth.getVoices().find((x) => x.name === s.voice);
      if (v) u.voice = v;
    }
    u.lang = s.lang ?? "en-US";
    u.rate = Math.min(3, Math.max(0.3, (s.rate ?? 1) * this.opts.rate()));
    u.pitch = s.pitch ?? 1;
    const advance = () => {
      if (token !== this.token || this.paused) return;
      this.at++;
      this.next(token);
    };
    u.onend = advance;
    // "interrupted"/"canceled" come from our own cancel(); anything else skips the chunk.
    u.onerror = (e) => {
      if (e.error !== "interrupted" && e.error !== "canceled") advance();
    };
    synth.speak(u);
  }

  private finish() {
    const done = this.done;
    this.done = undefined;
    done?.();
  }

  /** Cancels the current chunk but keeps the place; resume() says that chunk again. */
  pause() {
    this.paused = true;
    this.token++;
    window.speechSynthesis.cancel();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.next(++this.token);
  }

  stop() {
    this.paused = false;
    this.token++;
    window.speechSynthesis.cancel();
    this.finish();
  }
}
