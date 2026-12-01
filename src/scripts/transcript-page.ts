import { forget } from "./unlock";
import { openLocked } from "./lock";
import { applyPositions, renderToc, renderTranscript, sectionSpeakers, setSourceBase } from "./render";
import { Reader, WebSpeechVoice, speechSupported, type ReaderSegment, type Voice } from "./reader";
import { RecordedVoice, loadRecording, type SentenceEvent } from "./recorded";
import { follow, highlight, sentenceRanges, textNodes } from "./sentences";
import { apply, bind, choose, load, type Layout } from "./options";
import { setupFootnotes } from "./footnotes";
import type { Payload } from "../lib/transcript";
import type { Citation } from "../lib/citations";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const app = $<HTMLElement>("#reader-app");
const article = $<HTMLElement>("#transcript");
const toc = $<HTMLElement>("#toc-list");
const tocWrap = $<HTMLElement>("#toc");
const tools = $<HTMLElement>("#reader-tools");

const base = app.dataset.base!;
const citations = JSON.parse(document.getElementById("citations")?.textContent ?? "[]") as Citation[];

declare global {
  interface Window {
    /** The reading position, for the speech controls and the console. */
    transcriptReader?: Reader;
    transcriptVoice?: Voice;
  }
}

// ---------------------------------------------------------------- options

const options = load();
apply(options, article);
// The toolbar's two-way switch (Exchange / By party) and the options panel
// change the same setting; each keeps the other in sync. With script or
// compact active, neither side of the switch is pressed.
const switchButtons = [...document.querySelectorAll<HTMLButtonElement>("#layout-switch button")];
const syncSwitch = () => {
  for (const b of switchButtons) b.setAttribute("aria-pressed", String(b.dataset.layout === options.layout));
};
const refillOptions = bind($<HTMLFormElement>("#options"), options, (o) => {
  apply(o, article);
  applyPositions(article, o.layout);
  syncSwitch();
  jumpToHash(false);
});
for (const b of switchButtons) {
  b.addEventListener("click", () => {
    choose(options, "layout", b.dataset.layout as Layout);
    apply(options, article);
    applyPositions(article, options.layout);
    refillOptions();
    syncSwitch();
    jumpToHash(false);
  });
}
syncSwitch();

// The Exchange layout pins each section's label under the sticky toolbar.
const toolsBar = $<HTMLElement>("#reader-tools");
const setToolsHeight = () => {
  const sticky = getComputedStyle(toolsBar).position === "sticky";
  document.documentElement.style.setProperty("--tools-h", sticky ? `${toolsBar.offsetHeight}px` : "0px");
};
if (typeof ResizeObserver === "function") new ResizeObserver(setToolsHeight).observe(toolsBar);
window.addEventListener("resize", setToolsHeight);

// ------------------------------------------------------------- deep links

/** "#p34l18" or "#p58l21-p59l8" to [start id, end id]. */
function parseHash(hash: string): [string, string] | undefined {
  const m = /^#(p\d+(?:l\d+)?)(?:-(p\d+l\d+))?$/.exec(hash);
  return m ? [m[1]!, m[2] ?? m[1]!] : undefined;
}

function describeHash(hash: string) {
  const r = parseHash(hash);
  if (!r) return undefined;
  const ref = (id: string) => id.replace(/^p(\d+)l(\d+)$/, "$1:$2").replace(/^p(\d+)$/, "page $1");
  return r[0] === r[1] ? ref(r[0]) : `${ref(r[0])}–${ref(r[1])}`;
}

function jumpToHash(scroll = true) {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  document.querySelectorAll(".hit").forEach((e) => e.classList.remove("hit"));
  const range = parseHash(location.hash);
  const first = document.getElementById(range ? range[0] : id);
  if (!first) return;
  if (range && range[0] !== range[1]) {
    // Highlight every line of a cited range.
    const lines = [...article.querySelectorAll<HTMLElement>(".ln")];
    const a = lines.findIndex((l) => l.id === range[0]);
    const b = lines.findIndex((l) => l.id === range[1]);
    if (a >= 0 && b >= a) for (const l of lines.slice(a, b + 1)) l.classList.add("hit");
  } else if (first.classList.contains("ln")) {
    first.classList.add("hit");
  }
  if (scroll) first.scrollIntoView({ block: "center" });
}

// ---------------------------------------------------------------- reading

function show(payload: Payload) {
  setSourceBase(`${base}source/`);
  const segments = renderTranscript(payload, article, citations);
  applyPositions(article, options.layout);
  toc.replaceChildren(renderToc(payload.sections, sectionSpeakers(payload)));
  app.hidden = false;
  tocWrap.hidden = false;
  tools.hidden = false;
  setupFootnotes(article, citations, `${base}hashing-review/`);
  trackSection();
  void setupReader(segments);
  // Deep links (#p34l18, #p58l21-p59l8) work once the text is there.
  requestAnimationFrame(() => jumpToHash());
}

/**
 * Marks the section being read in the contents: the last heading above the
 * top of the screen (under the toolbar). Follows scrolling, so it also follows
 * reading aloud, which scrolls to each turn.
 */
function trackSection() {
  const links = [...toc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
  const targets = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))));
  let shown: HTMLAnchorElement | undefined;
  let queued = false;
  const update = () => {
    queued = false;
    const line = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tools-h")) || 0) + 80;
    let at: HTMLAnchorElement | undefined;
    targets.forEach((t, i) => {
      if (t && t.getBoundingClientRect().top <= line) at = links[i];
    });
    at ??= links[0];
    if (at === shown) return;
    shown?.removeAttribute("aria-current");
    at?.setAttribute("aria-current", "location");
    shown = at;
    // Keep it in view in the contents, which scroll on their own on wide screens.
    if (at && tocWrap.scrollHeight > tocWrap.clientHeight) {
      const r = at.getBoundingClientRect();
      const box = tocWrap.getBoundingClientRect();
      if (r.top < box.top + 40 || r.bottom > box.bottom - 40) tocWrap.scrollTop += r.top - box.top - box.height / 3;
    }
  };
  const queue = () => {
    if (!queued) (queued = true), requestAnimationFrame(update);
  };
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue);
  update();
}

async function setupReader(segments: ReaderSegment[]) {
  const reader = new Reader(segments, (s) => document.getElementById(s.id), "current");
  window.transcriptReader = reader;

  const browser = speechSupported() ? new WebSpeechVoice({ rate: () => options.rate, announce: () => options.announce }) : undefined;
  const manifest = await loadRecording(base);
  const recorded = manifest ? new RecordedVoice(manifest, base, () => options.rate) : undefined;
  if (!browser && !recorded) {
    document.documentElement.classList.add("no-speech");
    return;
  }
  if (recorded && browser) $<HTMLElement>("#voice-choice").hidden = false;
  if (!browser) $<HTMLInputElement>(`#options [name="announce"]`).closest("label")!.hidden = true;
  const choice = (): Voice => (recorded && (options.voice === "recorded" || !browser) ? recorded : browser!);
  let voice = choice();
  window.transcriptVoice = voice;
  $<HTMLFormElement>("#options").addEventListener("change", (e) => {
    if ((e.target as HTMLInputElement).name !== "voice") return;
    reader.stop(voice);
    voice = choice();
    window.transcriptVoice = voice;
  });

  const bar = $<HTMLElement>("#speech");
  bar.hidden = false;
  const play = $<HTMLButtonElement>("#sp-play");
  const stop = $<HTMLButtonElement>("#sp-stop");
  const now = $<HTMLElement>("#sp-now");
  const rate = $<HTMLSelectElement>("#sp-rate");
  rate.value = String(options.rate);
  if (rate.value !== String(options.rate)) rate.value = "1";

  /** Starts at the turn in view (or the highlighted one) when nothing is selected yet. */
  const startIndex = () => {
    if (reader.current) return reader.index;
    const firstVisible = segments.findIndex((s) => {
      const r = document.getElementById(s.id)?.getBoundingClientRect();
      return r && r.bottom > 80 && s.text;
    });
    return Math.max(0, firstVisible);
  };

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
  reader.addEventListener("state", label);
  reader.addEventListener("change", label);
  label();
  recorded?.addEventListener("loading", () => (now.textContent = "Loading the recording…"));
  recorded?.addEventListener("loaded", label);
  // The sentence being read, inside the turn's text (not its labels or line links).
  recorded?.addEventListener("sentence", (e) => {
    const { id, k } = (e as SentenceEvent).detail;
    const say = id ? document.getElementById(id)?.querySelector(".say") : null;
    if (!say || k < 0) return highlight("say-now", []);
    const nodes = textNodes(say, (t) => !!t.parentElement?.closest(".tx"));
    const sentence = sentenceRanges(nodes, recorded.shares(id))[k] ?? [];
    highlight("say-now", sentence);
    if (k > 0) follow(sentence[0]);
  });
  recorded?.addEventListener("failed", () => {
    reader.stop(recorded);
    now.textContent = "The recording couldn't be played.";
  });
  /** Safari only lets audio start inside the click; the file is decrypted after it. */
  const prime = () => {
    if (voice === recorded) recorded.prime();
  };

  play.addEventListener("click", () => {
    prime();
    if (reader.state === "playing") reader.pause(voice);
    else if (reader.state === "paused") reader.resume(voice);
    else void reader.play(voice, startIndex());
  });
  stop.addEventListener("click", () => reader.stop(voice));
  $<HTMLButtonElement>("#sp-prev").addEventListener("click", () => (prime(), reader.skip(voice, -1)));
  $<HTMLButtonElement>("#sp-next").addEventListener("click", () => (prime(), reader.skip(voice, 1)));
  rate.addEventListener("change", () => {
    choose(options, "rate", Number(rate.value));
    recorded?.setRate();
  });

  article.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button.play-here");
    if (b) {
      prime();
      void reader.play(voice, b.dataset.segment!);
    }
  });
  window.addEventListener("pagehide", () => reader.stop(voice));
}

// ----------------------------------------------------------------- unlock

const toPayload = (plain: ArrayBuffer) => JSON.parse(new TextDecoder().decode(plain)) as Payload;

function main() {
  const ref = describeHash(location.hash);
  void openLocked(`${base}transcript.enc.json`, (plain) => show(toPayload(plain)), ref && `After unlocking, the page goes to ${ref}.`);
}

$<HTMLButtonElement>("#lock-again").addEventListener("click", () => {
  window.transcriptReader?.stop(window.transcriptVoice);
  forget();
  location.reload();
});

window.addEventListener("hashchange", () => jumpToHash());
main();
