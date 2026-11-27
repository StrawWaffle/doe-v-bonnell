import { fetchEnvelope, forget, unlockFromSaved, unlockWithPassword, type Envelope } from "./unlock";
import { applyPositions, renderToc, renderTranscript, sectionSpeakers } from "./render";
import { Reader, WebSpeechVoice, speechSupported, type ReaderSegment, type Voice } from "./reader";
import { apply, bind, chooseLayout, load, save, type Layout } from "./options";
import { setupFootnotes } from "./footnotes";
import type { Payload } from "../lib/transcript";
import type { Citation } from "../lib/citations";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const app = $<HTMLElement>("#reader-app");
const lockBox = $<HTMLElement>("#lock");
const unavailable = $<HTMLElement>("#unavailable");
const form = $<HTMLFormElement>("#unlock-form");
const input = $<HTMLInputElement>("#password");
const remember = $<HTMLInputElement>("#remember");
const status = $<HTMLElement>("#unlock-status");
const pending = $<HTMLElement>("#pending-link");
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
    chooseLayout(options, b.dataset.layout as Layout);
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
  const segments = renderTranscript(payload, article, citations);
  applyPositions(article, options.layout);
  toc.replaceChildren(renderToc(payload.sections, sectionSpeakers(payload)));
  lockBox.hidden = true;
  app.hidden = false;
  tocWrap.hidden = false;
  tools.hidden = false;
  setupFootnotes(article, citations, `${base}hashing-review/`);
  setupReader(segments);
  // Deep links (#p34l18, #p58l21-p59l8) work once the text is there.
  requestAnimationFrame(() => jumpToHash());
}

function setupReader(segments: ReaderSegment[]) {
  const reader = new Reader(segments, (s) => document.getElementById(s.id), "current");
  window.transcriptReader = reader;

  if (!speechSupported()) {
    document.documentElement.classList.add("no-speech");
    return;
  }
  const voice = new WebSpeechVoice({ rate: () => options.rate, announce: () => options.announce });
  window.transcriptVoice = voice;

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

  play.addEventListener("click", () => {
    if (reader.state === "playing") reader.pause(voice);
    else if (reader.state === "paused") reader.resume(voice);
    else void reader.play(voice, startIndex());
  });
  stop.addEventListener("click", () => reader.stop(voice));
  $<HTMLButtonElement>("#sp-prev").addEventListener("click", () => reader.skip(voice, -1));
  $<HTMLButtonElement>("#sp-next").addEventListener("click", () => reader.skip(voice, 1));
  rate.addEventListener("change", () => {
    options.rate = Number(rate.value);
    save(options);
  });

  article.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button.play-here");
    if (b) void reader.play(voice, b.dataset.segment!);
  });
  window.addEventListener("pagehide", () => reader.stop(voice));
}

// ----------------------------------------------------------------- unlock

async function main() {
  const env: Envelope | undefined = await fetchEnvelope(`${base}transcript.enc.json`);
  if (!env) {
    lockBox.hidden = true;
    unavailable.hidden = false;
    return;
  }
  const ref = describeHash(location.hash);
  if (ref) {
    pending.textContent = `After unlocking, the page goes to ${ref}.`;
    pending.hidden = false;
  }
  const saved = await unlockFromSaved(env);
  if (saved) return show(saved);

  form.hidden = false;
  input.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = form.querySelector("button")!;
    button.disabled = true;
    status.textContent = "Opening…";
    try {
      show(await unlockWithPassword(input.value, env, remember.checked));
      input.value = "";
      status.textContent = "";
    } catch {
      status.textContent = "That password doesn't open it.";
      input.select();
    } finally {
      button.disabled = false;
    }
  });
}

$<HTMLButtonElement>("#lock-again").addEventListener("click", () => {
  window.transcriptReader?.stop(window.transcriptVoice);
  forget();
  location.reload();
});

window.addEventListener("hashchange", () => jumpToHash());
void main();
