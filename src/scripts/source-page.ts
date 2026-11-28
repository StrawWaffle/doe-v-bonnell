// The redacted court reporter's PDF (public/source.enc.json), decrypted in
// the browser and drawn with pdf.js: one canvas and text layer per page, drawn
// as it nears the screen. "#page=37" opens page 37, as the reader's page marks
// link it.

import "pdfjs-dist/web/pdf_viewer.css";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { openLocked } from "./lock";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const pagesBox = $<HTMLElement>("#pdf-pages");
const tools = $<HTMLElement>("#pdf-tools");
const status = $<HTMLElement>("#pdf-status");
const pageInput = $<HTMLInputElement>("#pdf-page");
const count = $<HTMLElement>("#pdf-count");
const readerLink = $<HTMLAnchorElement>("#pdf-reader");
const base = pagesBox.dataset.base!;

const FILE_NAME = "doe-v-bonnell-2026-10-02-hearing-transcript-redacted.pdf";
/** Zoom relative to fitting the page to the column's width. */
let zoom = 1;
let current = 1;

function pageFromHash(): number | undefined {
  const m = /^#page=(\d+)$/.exec(location.hash);
  return m ? Number(m[1]) : undefined;
}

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

  const scale = () => (Math.min(pagesBox.clientWidth, 900) / natural.width) * zoom;

  function layout() {
    const s = scale();
    for (const [, task] of drawn) task.cancel();
    drawn.clear();
    for (const box of boxes) {
      box.replaceChildren();
      box.style.width = `${natural.width * s}px`;
      box.style.height = `${natural.height * s}px`;
      box.style.setProperty("--total-scale-factor", String(s));
    }
    for (const box of boxes) if (near.has(box)) void draw(box);
  }

  async function draw(box: HTMLElement) {
    const n = Number(box.dataset.page);
    if (drawn.has(n)) return;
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
    } catch {
      // Cancelled by a zoom or resize; layout() draws it again.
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
    history.replaceState(null, "", `#page=${n}`);
  }

  function go(n: number) {
    const page = Math.min(Math.max(1, Math.round(n) || 1), doc.numPages);
    boxes[page - 1]!.scrollIntoView({ block: "start" });
    setCurrent(page);
  }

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
    const n = pageFromHash();
    if (n && n !== current) go(n);
  });

  let width = pagesBox.clientWidth;
  new ResizeObserver(() => {
    if (pagesBox.clientWidth === width) return;
    width = pagesBox.clientWidth;
    rezoom(zoom);
  }).observe(pagesBox);

  layout();
  go(pageFromHash() ?? 1);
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
