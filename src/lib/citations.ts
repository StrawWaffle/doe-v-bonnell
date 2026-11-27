// Footnote data for the reader, built at build time from the hashing review's
// Markdown: every "Tr. page:line" citation, the sentence of the review that
// makes it, and the section it sits in. All of it comes from the public
// review, so it ships unencrypted.

import { TRANSCRIPT_SOURCE, citationId, parseCitation, readerHash } from "./cite-ids.mjs";

export interface Citation {
  /** Anchor of the citation in the review: "tr-58-21". */
  id: string;
  /** As the review prints it: "58:21–59:8". */
  ref: string;
  start: { page: number; line: number };
  end: { page: number; line: number };
  /** Reader anchor: "#p58l21-p59l8". */
  hash: string;
  /** Heading of the review section the citation is in. */
  section: string;
  /** The review's sentence that makes the citation, as plain text. */
  excerpt: string;
}

const LINK = /\[([^\]]*)\]\(([^)\s]+)\)/g;
const ABBREVIATIONS = new Set(["Tr", "Mr", "Ms", "Dr", "No", "p", "pp", "v", "e.g", "i.e", "U.S", "S.D", "Fla", "Inc", "Supp", "Cal", "C.D", "Ex", "Dep", "al"]);
const MAX = 320;

/** Splits the review into blocks: paragraphs and list items, each under its heading. */
function blocks(md: string): { section: string; text: string }[] {
  const out: { section: string; text: string }[] = [];
  let section = "";
  let current: string[] = [];
  let quote = false;
  const flush = () => {
    if (current.length) out.push({ section, text: current.join(" ") });
    current = [];
  };
  for (const raw of md.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      section = heading[1]!.trim();
      continue;
    }
    if (!line.trim() || /^(```|---|\|)/.test(line.trim())) {
      flush();
      continue;
    }
    const isQuote = /^\s*>/.test(line);
    if (/^\s*(?:[-*]|\d+\.)\s+/.test(line) || isQuote !== quote) flush();
    quote = isQuote;
    current.push(line.trim().replace(/^>\s?/, ""));
  }
  flush();
  return out;
}

/** Markdown inline to plain text, keeping where each transcript citation sits. */
function plain(text: string) {
  const cites: { text: string; at: number }[] = [];
  let out = "";
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    out += strip(text.slice(last, m.index));
    if (TRANSCRIPT_SOURCE.test(m[2]!) && parseCitation(m[1]!)) cites.push({ text: m[1]!, at: out.length });
    out += strip(m[1]!);
    last = m.index! + m[0].length;
  }
  out += strip(text.slice(last));
  return { out: out.replace(/^\s*(?:[-*]|\d+\.)\s+/, (s) => " ".repeat(s.length)), cites };
}

const strip = (s: string) => s.replace(/\*\*|`/g, "");

/** Indexes where a sentence ends (just after the space that follows it). */
function sentenceEnds(text: string): number[] {
  const ends: number[] = [];
  for (const m of text.matchAll(/([.!?])(["”'’)\]]*)\s+(?=["“(\[A-Z0-9])/g)) {
    const before = text.slice(0, m.index! + 1);
    const word = /([A-Za-z.]+)\.$/.exec(before)?.[1];
    if (word && ABBREVIATIONS.has(word)) continue;
    if (/\d\.$/.test(before) && /^\d/.test(text.slice(m.index! + m[0].length))) continue;
    ends.push(m.index! + m[0].length);
  }
  return ends;
}

function sentenceAround(text: string, at: number, length: number): string {
  const ends = sentenceEnds(text);
  const starts = [0, ...ends].filter((e) => e <= at);
  const end = ends.find((e) => e > at + length) ?? text.length;
  // Step back a sentence while the excerpt starts inside a quotation (an odd
  // number of quote marks) or says too little besides the citation.
  let i = starts.length - 1;
  const quotes = (t: string) => (t.match(/"/g) ?? []).length;
  while (i > 0) {
    const t = text.slice(starts[i], end);
    if (quotes(t) % 2 === 0 && t.length - length >= 60) break;
    i--;
  }
  const start = starts[i] ?? 0;
  let s = text.slice(start, end).replace(/\s+/g, " ").trim();
  if (s.length > MAX) {
    // Keep the citation in view: cut from the front first.
    const rel = at - start;
    const from = Math.max(0, Math.min(rel - (MAX - 60), s.length - MAX));
    s = (from > 0 ? "…" : "") + s.slice(from, from + MAX).trim() + (from + MAX < s.length ? "…" : "");
  }
  return s;
}

export function extractCitations(md: string): Citation[] {
  const seen = new Map<string, number>();
  const out: Citation[] = [];
  for (const block of blocks(md.replace(/\r\n?/g, "\n"))) {
    const { out: text, cites } = plain(block.text);
    for (const c of cites) {
      const parsed = parseCitation(c.text)!;
      const key = `${parsed.start.page}:${parsed.start.line}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      out.push({
        id: citationId(parsed.start, n),
        ref: c.text.replace(/^Tr\.\s+/, ""),
        start: parsed.start,
        end: parsed.end,
        hash: readerHash(parsed),
        section: block.section,
        excerpt: sentenceAround(text, c.at, c.text.length),
      });
    }
  }
  return out;
}
