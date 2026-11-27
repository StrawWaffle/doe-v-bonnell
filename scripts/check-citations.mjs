// Prints the footnote data the reader gets from the hashing review.
//   node scripts/check-citations.mjs
import { readFileSync } from "node:fs";
import { extractCitations } from "../src/lib/citations.ts";

const cites = extractCitations(readFileSync(new URL("../src/data/hashing-review.md", import.meta.url), "utf8"));
console.log(`${cites.length} citations`);
for (const c of cites) console.log(`${c.id.padEnd(12)} ${c.hash.padEnd(16)} ${c.section}\n    ${c.excerpt}`);
