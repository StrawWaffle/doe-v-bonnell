// Read aloud on the PDF page: the same recording and turns as the reader,
// shown on the court reporter's pages. The turn being read is tinted in the
// PDF's text layer and the sentence being read stands out.
//
// The turns come from the transcript (decrypted with the key that opened the
// PDF), each with the page:line refs of its lines. A line is found on the page
// by its number in the left margin: the text beside a number is that line.

import { Reader, speakable, type ReaderSegment } from "./reader";
import { RecordedVoice, loadRecording, type SentenceEvent } from "./recorded";
import { follow, highlight, sentenceRanges, textNodes } from "./sentences";
import { fetchEnvelope, openWithCurrentKey } from "./unlock";
import { choose, load } from "./options";
import type { Payload } from "../lib/transcript";

export interface PdfPages {
  /** The page's text layer once it is drawn (drawing it if need be); undefined if the drawing was cancelled. */
  layer(page: number): Promise<HTMLElement | undefined>;
  /** Scrolls the line into view, unless it already is. */
  reveal(page: number, line: number): void;
  /** Whether the line is on screen now (false if its page isn't drawn). */
  shown(page: number, line: number): boolean;
  /** The first line whose top is in view under the toolbar, if the page under it is drawn. */
  topLine(): { page: number; line: number } | undefined;
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

/** The text layer's text, line by line: transcript line number to its text nodes, left to right. */
export function layerLines(layer: HTMLElement): Map<number, { nodes: Text[]; top: number }> {
  const box = layer.getBoundingClientRect();
  const spans = [...layer.children].filter((c): c is HTMLSpanElement => c.tagName === "SPAN" && !c.classList.contains("markedContent"));
  const info = spans.map((el) => {
    const r = el.getBoundingClientRect();
    return { el, left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, y: (r.top + r.bottom) / 2 - box.top, text: el.textContent ?? "" };
  });
  // Line numbers: 1 to 25 down the left margin.
  const numbers = new Map<number, (typeof info)[number]>();
  for (const i of info) {
    if (!/^\s*\d{1,2}\s*$/.test(i.text) || i.left > box.width * 0.2) continue;
    const n = Number(i.text.trim());
    const had = numbers.get(n);
    if (!had || i.left < had.left) numbers.set(n, i);
  }
  const out = new Map<number, { nodes: Text[]; top: number }>();
  if (numbers.size < 2) return out;
  const sorted = [...numbers].sort((a, b) => a[0] - b[0]);
  const steps = sorted.slice(1).map(([n, i], k) => (i.y - sorted[k]![1].y) / (n - sorted[k]![0])).sort((a, b) => a - b);
  const gap = steps[steps.length >> 1]!;
  const margin = Math.max(...sorted.map(([, i]) => i.right));
  const numberSpans = new Set(sorted.map(([, i]) => i));
  const rows = new Map<number, (typeof info)[number][]>();
  for (const i of info) {
    if (numberSpans.has(i) || i.left < margin - 1) continue;
    let line = 0;
    let d = Infinity;
    for (const [n, num] of sorted) {
      const dn = Math.abs(i.y - num.y);
      if (dn < d) (d = dn), (line = n);
    }
    if (d > gap * 0.55) continue;
    rows.set(line, [...(rows.get(line) ?? []), i]);
  }
  for (const [n, row] of rows) {
    row.sort((a, b) => a.left - b.left);
    out.set(n, { nodes: row.flatMap((i) => textNodes(i.el)), top: numbers.get(n)!.top });
  }
  return out;
}

export async function setupReading(base: string, pages: PdfPages) {
  const env = await fetchEnvelope(`${base}transcript.enc.json`);
  if (!env) return;
  let payload: Payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(await openWithCurrentKey(env))) as Payload;
  } catch {
    return;
  }
  const manifest = await loadRecording(base);
  if (!manifest) return;

  const who = new Map(payload.speakers.map((s) => [s.key, s]));
  const lines = new Map<string, { page: number; line: number }[]>();
  const segments: ReaderSegment[] = payload.blocks.map((b, index) => {
    lines.set(
      b.id,
      b.lines.filter((l) => l.s === "t").map((l) => {
        const [page, line] = l.ref.split(":").map(Number);
        return { page: page!, line: line! };
      }),
    );
    return { id: b.id, index, kind: b.kind, speaker: who.get(b.speaker)!, ...(b.qa ? { qa: b.qa } : {}), text: b.text, start: b.start, end: b.end };
  });
  const options = load();
  const voice = new RecordedVoice(manifest, base, () => options.rate);
  const reader = new Reader(segments, () => null);
  const readable = (s: ReaderSegment) => speakable(s) && voice.has(s);

  // ------------------------------------------------------------ marking

  /** The turn's text nodes on the drawn pages, in reading order. */
  async function turnNodes(seg: ReaderSegment): Promise<Text[]> {
    const refs = lines.get(seg.id) ?? [];
    const byPage = new Map<number, Map<number, { nodes: Text[] }>>();
    for (const p of new Set(refs.map((r) => r.page))) {
      const layer = await pages.layer(p);
      if (layer) byPage.set(p, layerLines(layer));
    }
    return refs.flatMap((r) => byPage.get(r.page)?.get(r.line)?.nodes ?? []);
  }

  let marked = { id: "", k: -1 };
  let marking = 0;
  /** The sentence last followed, as "turn id:k". */
  let followed = "";
  async function mark() {
    const run = ++marking;
    const seg = reader.current;
    if (!seg) {
      highlight("say-turn", []);
      highlight("say-now", []);
      return;
    }
    const nodes = await turnNodes(seg);
    if (run !== marking) return;
    const label = seg.qa ? "qa" : seg.kind === "speech" || seg.kind === "unknown" ? "speaker" : "none";
    const parts = sentenceRanges(nodes, voice.shares(seg.id), label);
    highlight("say-turn", parts.flat());
    const sentence = reader.state !== "idle" && marked.id === seg.id ? (parts[marked.k] ?? []) : [];
    highlight("say-now", sentence);
    // A long turn runs off the screen; the page follows it (but not while the turn's first line is still scrolling in).
    const key = `${seg.id}:${marked.k}`;
    if (marked.k > 0 && sentence.length && followed !== key) follow(sentence[0]);
    if (sentence.length) followed = key;
  }
  /** Marks again after a page is drawn or redrawn (zoom, resize), since its text is new. */
  const remark = () => void mark();

  voice.addEventListener("sentence", (e) => {
    marked = (e as SentenceEvent).detail;
    void mark();
  });
  reader.addEventListener("change", () => {
    const first = lines.get(reader.current!.id)?.[0];
    if (first) pages.reveal(first.page, first.line);
    void mark();
  });

  // ------------------------------------------------------------ controls

  const bar = $<HTMLElement>("#speech");
  const play = $<HTMLButtonElement>("#sp-play");
  const stop = $<HTMLButtonElement>("#sp-stop");
  const now = $<HTMLElement>("#sp-now");
  const rate = $<HTMLSelectElement>("#sp-rate");
  bar.hidden = false;
  rate.value = String(options.rate);
  if (rate.value !== String(options.rate)) rate.value = "1";

  const label = () => {
    const s = reader.state;
    const word = s === "playing" ? "Pause" : s === "paused" ? "Resume" : "Read aloud";
    play.dataset.state = s;
    play.setAttribute("aria-label", word);
    play.title = word;
    play.setAttribute("aria-pressed", String(s === "playing"));
    stop.disabled = s === "idle";
    const c = reader.current;
    now.textContent = c && s !== "idle" ? `${s === "paused" ? "Paused at" : "Reading"} ${c.start}, ${c.speaker.name || "narration"}` : "";
  };
  reader.addEventListener("state", () => {
    label();
    void mark();
  });
  reader.addEventListener("change", label);
  label();
  voice.addEventListener("loading", () => (now.textContent = "Loading the recording…"));
  voice.addEventListener("loaded", label);
  voice.addEventListener("failed", () => {
    reader.stop(voice);
    now.textContent = "The recording couldn't be played.";
  });

  /**
   * Where reading starts: the turn last read if it is still on screen, or else
   * the first turn that ends at or after the top line in view.
   */
  const startIndex = () => {
    const last = reader.current && lines.get(reader.current.id)?.[0];
    if (last && pages.shown(last.page, last.line)) return reader.index;
    const top = pages.topLine();
    if (!top) return 0;
    const at = top.page * 100 + top.line;
    const i = segments.findIndex((s) => {
      const r = lines.get(s.id)?.at(-1);
      return readable(s) && r && r.page * 100 + r.line >= at;
    });
    return Math.max(0, i);
  };

  play.addEventListener("click", () => {
    voice.prime();
    if (reader.state === "playing") reader.pause(voice);
    else if (reader.state === "paused") reader.resume(voice);
    else void reader.play(voice, startIndex(), readable);
  });
  stop.addEventListener("click", () => reader.stop(voice));
  const skip = (d: 1 | -1) => {
    voice.prime();
    let target: number | undefined;
    if (!reader.current) target = startIndex();
    else
      for (let i = reader.index + d; i >= 0 && i < segments.length; i += d)
        if (readable(segments[i]!)) {
          target = i;
          break;
        }
    if (target === undefined) return;
    if (reader.state === "idle") reader.goTo(target, false);
    else void reader.play(voice, target, readable);
  };
  $<HTMLButtonElement>("#sp-prev").addEventListener("click", () => skip(-1));
  $<HTMLButtonElement>("#sp-next").addEventListener("click", () => skip(1));
  rate.addEventListener("change", () => {
    choose(options, "rate", Number(rate.value));
    voice.setRate();
  });
  window.addEventListener("pagehide", () => reader.stop(voice));

  return { remark };
}
