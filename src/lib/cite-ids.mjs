// Shared by the review's link rewriting (transcript-links.mjs, at Markdown
// render time) and the footnote data for the reader (citations.ts), so both
// give the same citation the same anchor.

/** Where the review links its "Tr." citations: this site's reader, by absolute URL so the rentry copy works too. */
export const SITE_READER = "https://strawwaffle.dev/doe-v-bonnell/";
export const TRANSCRIPT_SOURCE = /^https:\/\/strawwaffle\.dev\/doe-v-bonnell\/(#p\d+l\d+(-p\d+l\d+)?)?$/;

/** "Tr. 58:21–59:8", "Tr. 99:17–20", "Tr. 99:17" */
export const CITATION = /^Tr\.\s+(\d+):(\d+)(?:\s*[–-]\s*(?:(\d+):)?(\d+))?/;

/**
 * @param {string} text link text
 * @returns {{ start: { page: number, line: number }, end: { page: number, line: number } } | undefined}
 */
export function parseCitation(text) {
  const m = CITATION.exec(text.trim());
  if (!m) return undefined;
  const start = { page: Number(m[1]), line: Number(m[2]) };
  const end = m[4] ? { page: m[3] ? Number(m[3]) : start.page, line: Number(m[4]) } : start;
  return { start, end };
}

/**
 * Reader anchor for a citation: "#p58l21" for one line, "#p58l21-p59l8" for a range.
 * @param {{ start: { page: number, line: number }, end: { page: number, line: number } }} c
 */
export function readerHash(c) {
  const a = `p${c.start.page}l${c.start.line}`;
  const same = c.start.page === c.end.page && c.start.line === c.end.line;
  return same ? `#${a}` : `#${a}-p${c.end.page}l${c.end.line}`;
}

/**
 * Stable id for the nth (1-based) citation in the review that starts at a
 * line: "tr-58-21", then "tr-58-21-2".
 * @param {{ page: number, line: number }} start
 * @param {number} n
 */
export function citationId(start, n) {
  return `tr-${start.page}-${start.line}${n > 1 ? `-${n}` : ""}`;
}
