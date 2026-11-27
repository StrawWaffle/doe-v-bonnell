// Copies the hashing review from the Workshop into src/data/ with LF line
// endings. The review is public (it is published on rentry), so the copy is
// committed. The transcript is NOT copied: scripts/build-transcript.mjs reads
// it from outside the repo and only its ciphertext is kept.
//
//   npm run sync                      (Workshop at ../../../Workshop)
//   WORKSHOP=/path/to/Workshop npm run sync

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const workshop = resolve(root, process.env.WORKSHOP ?? "../../../Workshop");
const review = readFileSync(join(workshop, "doe-v-bonnell-pena-hashing-review.md"), "utf8").replace(/\r\n?/g, "\n");
writeFileSync(join(root, "src/data/hashing-review.md"), review);
console.log("review: copied to src/data/hashing-review.md");
