// Sätteri hast plugin for the hashing review. The review links its
// "Tr. page:line" citations to the reader at its absolute address (so the
// rentry copy works too); on this site they become same-origin links to the
// line or range anchor (#p58l21-p59l8), checked against the citation text,
// and each gets a stable id (tr-58-21) so the reader's footnotes can link
// back to it. Other links to the reader become same-origin too.

import { SITE_READER, TRANSCRIPT_SOURCE, citationId, parseCitation, readerHash } from "./cite-ids.mjs";

/** @param {string} base base path with a trailing slash */
export function transcriptLinks(base) {
  /** @type {Map<string, number>} */
  let seen = new Map();
  return {
    name: "transcript-links",
    before() {
      seen = new Map();
    },
    element: {
      filter: ["a"],
      visit(node, ctx) {
        const href = String(node.properties?.href ?? "");
        if (!TRANSCRIPT_SOURCE.test(href)) return;
        const c = parseCitation(ctx.textContent(node));
        if (!c) {
          ctx.setProperty(node, "href", base + href.slice(SITE_READER.length));
          return;
        }
        if (href.includes("#") && href.slice(href.indexOf("#")) !== readerHash(c)) {
          throw new Error(`Review link ${href} doesn't match its citation "${ctx.textContent(node)}"`);
        }
        const key = `${c.start.page}:${c.start.line}`;
        const n = (seen.get(key) ?? 0) + 1;
        seen.set(key, n);
        ctx.setProperty(node, "href", `${base}${readerHash(c)}`);
        ctx.setProperty(node, "id", citationId(c.start, n));
        ctx.setProperty(node, "title", "In the transcript reader");
        ctx.setProperty(node, "className", ["tr"]);
      },
    },
  };
}
