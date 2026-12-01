// Highlights the sentence being read aloud, on the reader and on the PDF.
//
// The recording knows when each sentence of a turn starts and how far into the
// turn's text it starts (the share of its letters before it). The text shown
// on the page isn't quite the text that was spoken (numbers were spelled out
// for the voice, the PDF has the speaker's label), so each sentence is placed
// at its share of the shown text's letters and then moved to the nearest
// sentence end, if there is one close by.
//
// Highlighting uses the CSS Custom Highlight API, which marks ranges without
// changing the page; browsers without it just don't show the sentence.

/** The text nodes under `root`, in order, that pass `keep`. */
export function textNodes(root: Node, keep: (t: Text) => boolean = () => true): Text[] {
  const out: Text[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (keep(n as Text) && (n as Text).data.trim()) out.push(n as Text);
  return out;
}

const SENTENCE_END = /[.?!]+["'”’)\]]*\s+(?=\S)/g;
const LABEL = {
  qa: /^\s*[QA](?![a-z])[.:]?\s*/,
  speaker: /^\s*[A-Z][A-Z.'’ -]{1,40}:\s*/,
  none: /^\s*/,
};

/**
 * Splits a turn's text (the given nodes, in reading order) into one list of
 * ranges per sentence, at the shares given (the first is 0). Each range stays
 * inside one text node, so text in between that isn't part of the turn (line
 * numbers, other lines) is never marked.
 */
export function sentenceRanges(nodes: Text[], shares: number[], label: keyof typeof LABEL = "none"): Range[][] {
  let s = "";
  const at: { node: Text; start: number }[] = [];
  for (const node of nodes) {
    if (s && !/\s$/.test(s) && !/^\s/.test(node.data)) s += " ";
    at.push({ node, start: s.length });
    s += node.data;
  }
  const body = LABEL[label].exec(s)?.[0].length ?? 0;
  const end = s.trimEnd().length;
  const letters: number[] = [];
  for (let i = body; i < end; i++) if (/[\p{L}\p{N}]/u.test(s[i]!)) letters.push(i);
  const L = letters.length;
  /** How many letters come before char c. */
  const lettersBefore = (c: number) => {
    let lo = 0;
    let hi = L;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (letters[mid]! < c) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const ends = [...s.matchAll(SENTENCE_END)].map((m) => m.index! + m[0].length).filter((c) => c > body && c < end);

  const bounds = [body];
  for (let k = 1; k < shares.length; k++) {
    const prev = bounds[bounds.length - 1]!;
    const want = Math.round(shares[k]! * L);
    const room = Math.min(shares[k]! - shares[k - 1]!, (shares[k + 1] ?? 1) - shares[k]!) * L;
    let best: number | undefined;
    let dist = Infinity;
    for (const c of ends) {
      const d = Math.abs(lettersBefore(c) - want);
      if (c > prev && d < dist) (best = c), (dist = d);
    }
    let c: number;
    if (best !== undefined && dist <= Math.max(8, room * 0.5)) c = best;
    else {
      // No sentence end near: start at the beginning of the word there.
      c = letters[Math.min(want, L - 1)] ?? end;
      while (c > prev + 1 && !/\s/.test(s[c - 1]!)) c--;
    }
    bounds.push(Math.max(c, prev));
  }
  bounds.push(end);

  return bounds.slice(0, -1).map((a, k) => {
    let b = bounds[k + 1]!;
    while (b > a && /\s/.test(s[b - 1]!)) b--;
    const out: Range[] = [];
    for (const { node, start } of at) {
      const from = Math.max(a, start) - start;
      const to = Math.min(b, start + node.data.length) - start;
      if (to <= from) continue;
      const r = document.createRange();
      r.setStart(node, from);
      r.setEnd(node, to);
      out.push(r);
    }
    return out;
  });
}

const supported = () => typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight === "function";

/** Shows `ranges` as the named highlight (styled with ::highlight(name)); none clears it. */
export function highlight(name: string, ranges: Range[]) {
  if (!supported()) return;
  if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
  else CSS.highlights.delete(name);
}

/** Scrolls so a sentence being read stays on screen, below the sticky toolbar. */
export function follow(range: Range | undefined) {
  const r = range?.getBoundingClientRect();
  if (!r || (!r.width && !r.height)) return;
  const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tools-h")) || 0;
  if (r.top >= top + 8 && r.bottom <= window.innerHeight - 40) return;
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollBy({ top: r.top - top - window.innerHeight * 0.25, behavior: smooth ? "smooth" : "auto" });
}
