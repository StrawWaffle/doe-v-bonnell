// The redacted court reporter's PDF (public/source.enc.json), decrypted in
// the browser and drawn with pdf.js: one canvas and text layer per page, drawn
// as it nears the screen. "#page=37" opens page 37, as the reader's page marks
// link it; "#page=37&line=12" scrolls to that line, as the contents do. Search
// looks through every page's text and highlights the matches in the text layer.
// Read aloud plays the recording and marks what is being read (pdf-reading.ts).

import "pdfjs-dist/web/pdf_viewer.css";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { openLocked } from "./lock";
import { layerLines, setupReading } from "./pdf-reading";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const pagesBox = $<HTMLElement>("#pdf-pages");
const tools = $<HTMLElement>("#pdf-tools");
const status = $<HTMLElement>("#pdf-status");
const pageInput = $<HTMLInputElement>("#pdf-page");
const count = $<HTMLElement>("#pdf-count");
const readerLink = $<HTMLAnchorElement>("#pdf-reader");
const tocWrap = $<HTMLElement>("#toc");
const tocLinks = [...tocWrap.querySelectorAll<HTMLAnchorElement>("a[data-page]")];
const findForm = $<HTMLFormElement>("#pdf-find");
const query = $<HTMLInputElement>("#pdf-q");
const hitsOut = $<HTMLElement>("#pdf-hits");
const hitPrev = $<HTMLButtonElement>("#pdf-hit-prev");
const hitNext = $<HTMLButtonElement>("#pdf-hit-next");
const base = pagesBox.dataset.base!;

const FILE_NAME = "doe-v-bonnell-2026-10-02-hearing-transcript-redacted.pdf";
/** Zoom relative to fitting the page to the column's width. */
let zoom = 1;
let current = 1;

function fromHash(): { page: number; line?: number } | undefined {
  const m = /^#page=(\d+)(?:&line=(\d+))?$/.exec(location.hash);
  return m ? { page: Number(m[1]), line: m[2] ? Number(m[2]) : undefined } : undefined;
}
const pageFromHash = () => fromHash()?.page;

async function show(plain: ArrayBuffer) {
  status.textContent = "Loading the PDF…";
  const blob = new Blob([plain], { type: "application/pdf" });
  const pdfjs = await import("pdfjs-dist");
  // Bundled by Vite as a plain .js worker, so no host has to know .mjs.
  const { default: PdfWorker } = await import("pdfjs-dist/build/pdf.worker.min.mjs?worker");
  pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
  // pdf.js takes the buffer over, so it gets its own copy.
  const doc = await pdfjs.getDocument({ data: new Uint8Array(plain.slice(0)) }).promise;
  status.textContent = "";
  tools.hidden = false;
  pagesBox.hidden = false;
  tocWrap.hidden = false;
  // A page jumped to starts below the sticky toolbar.
  new ResizeObserver(() => {
    const sticky = getComputedStyle(tools).position === "sticky";
    document.documentElement.style.setProperty("--tools-h", sticky ? `${tools.offsetHeight}px` : "0px");
  }).observe(tools);
  pageInput.max = String(doc.numPages);
  count.textContent = `of ${doc.numPages}`;

  $<HTMLButtonElement>("#pdf-download").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = FILE_NAME;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  });

  await viewer(doc, pdfjs);
}

async function viewer(doc: PDFDocumentProxy, pdfjs: typeof import("pdfjs-dist")) {
  const first = await doc.getPage(1);
  const natural = first.getViewport({ scale: 1 });

  // One box per page, sized before anything is drawn so the scroll position
  // means something straight away.
  const boxes = Array.from({ length: doc.numPages }, (_, i) => {
    const box = document.createElement("div");
    box.className = "pdf-page";
    box.id = `page-${i + 1}`;
    box.dataset.page = String(i + 1);
    box.setAttribute("aria-label", `Page ${i + 1}`);
    pagesBox.append(box);
    return box;
  });
  const drawn = new Map<number, RenderTask>();
  /** Each drawn page's text layer, once its text is in. */
  const layers = new Map<number, Promise<HTMLElement | undefined>>();
  let reading: { remark: () => void } | undefined;

  const scale = () => (Math.min(pagesBox.clientWidth, 900) / natural.width) * zoom;

  function layout() {
    const s = scale();
    for (const [, task] of drawn) task.cancel();
    drawn.clear();
    layers.clear();
    for (const box of boxes) {
      box.replaceChildren();
      box.style.width = `${natural.width * s}px`;
      box.style.height = `${natural.height * s}px`;
      box.style.setProperty("--total-scale-factor", String(s));
    }
    for (const box of boxes) if (near.has(box)) void draw(box);
  }

  function draw(box: HTMLElement): Promise<HTMLElement | undefined> {
    const n = Number(box.dataset.page);
    let done = layers.get(n);
    if (!done) layers.set(n, (done = drawPage(box, n)));
    return done;
  }

  async function drawPage(box: HTMLElement, n: number): Promise<HTMLElement | undefined> {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: scale() });
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    const task = page.render({ canvas, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
    drawn.set(n, task);
    const text = document.createElement("div");
    text.className = "textLayer";
    box.replaceChildren(canvas, text);
    try {
      await task.promise;
      await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport }).render();
      paint(n, text);
      reading?.remark();
      return text;
    } catch {
      // Cancelled by a zoom or resize; layout() draws it again.
      return undefined;
    }
  }

  // Draws pages as they come within a couple of screens.
  const near = new Set<HTMLElement>();
  const drawer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const box = e.target as HTMLElement;
        if (e.isIntersecting) {
          near.add(box);
          void draw(box);
        } else {
          near.delete(box);
        }
      }
    },
    { rootMargin: "1500px 0px" },
  );
  for (const box of boxes) drawer.observe(box);

  // The page under the middle of the screen is the current one.
  const tracker = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        setCurrent(Number((e.target as HTMLElement).dataset.page));
      }
    },
    { rootMargin: "-50% 0px -50% 0px" },
  );
  for (const box of boxes) tracker.observe(box);

  function setCurrent(n: number) {
    current = n;
    pageInput.value = String(n);
    // The reader has pages 1 to 101; the word index after that is only here.
    readerLink.href = n <= 101 ? `${base}#p${n}` : base;
    if (!location.hash.startsWith(`#page=${n}&`)) history.replaceState(null, "", `#page=${n}`);
    // The section this page is in: the last heading that starts on or before it.
    let at: HTMLAnchorElement | undefined;
    for (const a of tocLinks) if (Number(a.dataset.page) <= n) at = a;
    for (const a of tocLinks) {
      if (a === at) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    }
  }

  function go(n: number, line?: number) {
    const page = Math.min(Math.max(1, Math.round(n) || 1), doc.numPages);
    boxes[page - 1]!.scrollIntoView({ block: "start" });
    setCurrent(page);
    if (line) void toLine(page, line);
  }

  /** Scrolls to a transcript line, found by its number in the page's left margin. */
  async function toLine(n: number, line: number) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: scale() });
    const content = await page.getTextContent();
    let best: number[] | undefined;
    for (const item of content.items) {
      if (!("str" in item) || item.str.trim() !== String(line)) continue;
      if (!best || item.transform[4]! < best[4]!) best = item.transform;
    }
    if (!best) return;
    const [, y] = viewport.convertToViewportPoint(best[4]!, best[5]!);
    const box = boxes[n - 1]!;
    const toolsH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tools-h")) || 0;
    window.scrollTo({ top: box.getBoundingClientRect().top + window.scrollY + y! - toolsH - 48 });
  }

  // ------------------------------------------------------------ search

  /** Each page's text as the text layer lays it out: items in order, a newline at each line end. */
  let texts: Promise<string[]> | undefined;
  const pageTexts = () =>
    (texts ??= Promise.all(
      boxes.map((_, i) =>
        doc
          .getPage(i + 1)
          .then((p) => p.getTextContent())
          .then((c) => c.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : "")).join("")),
      ),
    ));
  let rx: RegExp | undefined;
  let hits: { page: number; k: number }[] = [];
  let hit = -1;

  function pattern(q: string) {
    const words = q.trim().split(/\s+/).filter(Boolean);
    return words.length ? new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "gi") : undefined;
  }

  /** Marks the matches in one page's text layer; the current one stands out. */
  function paint(n: number, layer: HTMLElement) {
    for (const m of layer.querySelectorAll("mark.hit")) {
      const parent = m.parentNode!;
      m.replaceWith(...m.childNodes);
      parent.normalize();
    }
    if (!rx) return;
    let s = "";
    const nodes: { node: Text; start: number }[] = [];
    const walk = (el: Node) => {
      for (const child of el.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          nodes.push({ node: child as Text, start: s.length });
          s += (child as Text).data;
        } else if (child.nodeName === "BR") s += "\n";
        else walk(child);
      }
    };
    walk(layer);
    const ranges = [...s.matchAll(rx)].map((m) => [m.index!, m.index! + m[0].length] as const);
    const now = hits[hit]?.page === n ? hits[hit]!.k : -1;
    // From the end, so splitting a node leaves the offsets before it as they were.
    for (let k = ranges.length - 1; k >= 0; k--) {
      const [a, b] = ranges[k]!;
      for (let j = nodes.length - 1; j >= 0; j--) {
        const { node, start } = nodes[j]!;
        const end = start + node.data.length;
        if (end <= a || start >= b) continue;
        const range = document.createRange();
        range.setStart(node, Math.max(a, start) - start);
        range.setEnd(node, Math.min(b, end) - start);
        const mark = document.createElement("mark");
        mark.className = k === now ? "hit now" : "hit";
        mark.dataset.k = String(k);
        range.surroundContents(mark);
      }
    }
  }

  const repaint = () => {
    for (const box of boxes) {
      const layer = box.querySelector<HTMLElement>(".textLayer");
      if (layer) paint(Number(box.dataset.page), layer);
    }
  };

  function showHit() {
    hitPrev.disabled = hitNext.disabled = hits.length < 2;
    hitsOut.textContent = !rx ? "" : hits.length ? `${hit + 1} of ${hits.length}` : "No matches";
    repaint();
    const h = hits[hit];
    if (!h) return;
    if (current !== h.page || !boxes[h.page - 1]!.querySelector("mark.now")) go(h.page);
    // The page may still be drawing; the match is marked once it is.
    const reveal = (tries: number) => {
      const m = boxes[h.page - 1]!.querySelector("mark.now");
      if (m) m.scrollIntoView({ block: "center" });
      else if (tries > 0) setTimeout(() => reveal(tries - 1), 100);
    };
    reveal(30);
  }

  async function search() {
    rx = pattern(query.value);
    hits = [];
    hit = -1;
    if (rx) {
      const all = await pageTexts();
      all.forEach((t, i) => {
        const count = [...t.matchAll(rx!)].length;
        for (let k = 0; k < count; k++) hits.push({ page: i + 1, k });
      });
      // Start from the page in view.
      hit = hits.length ? Math.max(0, hits.findIndex((h) => h.page >= current)) : -1;
    }
    showHit();
  }

  const step = (d: 1 | -1) => {
    if (!hits.length) return;
    hit = (hit + d + hits.length) % hits.length;
    showHit();
  };
  let typing = 0;
  query.addEventListener("input", () => {
    clearTimeout(typing);
    typing = window.setTimeout(() => void search(), 250);
  });
  findForm.addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(typing);
    if (rx?.source !== pattern(query.value)?.source) void search();
    else step(1);
  });
  query.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.shiftKey) {
      e.preventDefault();
      step(-1);
    } else if (e.key === "Escape") {
      query.value = "";
      void search();
    }
  });
  hitPrev.addEventListener("click", () => step(-1));
  hitNext.addEventListener("click", () => step(1));
  tocWrap.addEventListener("click", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>("a[data-page]");
    if (!a) return;
    e.preventDefault();
    history.replaceState(null, "", a.getAttribute("href")!);
    const h = fromHash()!;
    go(h.page, h.line);
  });

  $<HTMLButtonElement>("#pdf-prev").addEventListener("click", () => go(current - 1));
  $<HTMLButtonElement>("#pdf-next").addEventListener("click", () => go(current + 1));
  pageInput.addEventListener("change", () => go(Number(pageInput.value)));
  const rezoom = (z: number) => {
    const keep = current;
    zoom = Math.min(Math.max(z, 0.5), 3);
    layout();
    go(keep);
  };
  $<HTMLButtonElement>("#pdf-in").addEventListener("click", () => rezoom(zoom * 1.25));
  $<HTMLButtonElement>("#pdf-out").addEventListener("click", () => rezoom(zoom / 1.25));
  $<HTMLButtonElement>("#pdf-fit").addEventListener("click", () => rezoom(1));
  window.addEventListener("hashchange", () => {
    const h = fromHash();
    if (h && (h.page !== current || h.line)) go(h.page, h.line);
  });

  let width = pagesBox.clientWidth;
  new ResizeObserver(() => {
    if (pagesBox.clientWidth === width) return;
    width = pagesBox.clientWidth;
    rezoom(zoom);
  }).observe(pagesBox);

  layout();
  const start = fromHash();
  go(start?.page ?? 1, start?.line);

  // ------------------------------------------------------------ read aloud

  const toolsTop = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tools-h")) || 0;
  /** A line's top on screen, if its page is drawn. */
  const lineY = (n: number, line: number) => {
    const box = boxes[n - 1];
    const layer = box?.querySelector<HTMLElement>(".textLayer");
    const at = layer && layerLines(layer).get(line);
    return at ? box!.getBoundingClientRect().top + at.top : undefined;
  };
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  reading = await setupReading(base, {
    layer: (n) => (n >= 1 && n <= boxes.length ? draw(boxes[n - 1]!) : Promise.resolve(undefined)),
    reveal(n, line) {
      const box = boxes[n - 1];
      if (!box) return;
      void draw(box).then((layer) => {
        const y = lineY(n, line);
        // Already in view, with room for a few lines below it: leave the page be.
        if (y !== undefined && y > toolsTop() + 8 && y < window.innerHeight * 0.75) return;
        const top = (y ?? box.getBoundingClientRect().top) - toolsTop() - window.innerHeight * 0.2;
        if (layer) window.scrollTo({ top: window.scrollY + top, behavior: reduced() ? "auto" : "smooth" });
      });
    },
    shown(n, line) {
      const y = lineY(n, line);
      return y !== undefined && y > toolsTop() && y < window.innerHeight - 20;
    },
    topLine() {
      const box = boxes[current - 1]!;
      const layer = box.querySelector<HTMLElement>(".textLayer");
      if (!layer) return { page: current, line: 1 };
      const top = toolsTop() - box.getBoundingClientRect().top;
      for (const [line, at] of [...layerLines(layer)].sort((a, b) => a[0] - b[0])) if (at.top >= top) return { page: current, line };
      return { page: current + 1, line: 1 };
    },
  });
}

const wanted = pageFromHash();
void openLocked(
  `${base}source.enc.json`,
  (plain) =>
    void show(plain).catch(() => {
      status.textContent = "The PDF couldn't be shown in this browser.";
    }),
  wanted ? `After unlocking, the PDF opens at page ${wanted}.` : undefined,
);
