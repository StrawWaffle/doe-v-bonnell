// Withholds the spans in scripts/redactions.json from the transcript's
// page:line text. Shared by the encrypted build and the read-aloud renderer,
// so both say exactly the same thing.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Replaces the spans in scripts/redactions.json with [[withheld:label]]. */
export function withhold(text) {
  const { spans } = JSON.parse(readFileSync(join(root, "scripts/redactions.json"), "utf8"));
  const byRef = new Map();
  for (const s of spans) byRef.set(s.ref, [...(byRef.get(s.ref) ?? []), s]);
  const problems = [];
  let applied = 0;
  const lines = text.split("\n").map((line) => {
    const m = /^(\d+:\d+) (.*)$/.exec(line);
    if (!m || !byRef.has(m[1])) return line;
    let body = m[2];
    for (const s of [...byRef.get(m[1])].sort((a, b) => b.start - a.start)) {
      if (m[2].length !== s.lineLength) {
        problems.push(`${s.ref}: line is ${m[2].length} characters, redactions.json expects ${s.lineLength}`);
        continue;
      }
      if (!s.label || /[\[\]]/.test(s.label)) {
        problems.push(`${s.ref}: needs a label without brackets`);
        continue;
      }
      body = body.slice(0, s.start) + `[[withheld:${s.label}]]` + body.slice(s.end);
      applied++;
    }
    return `${m[1]} ${body}`;
  });
  if (problems.length || applied !== spans.length) {
    console.error("transcript: the source changed; check these lines and update scripts/redactions.json:\n  " + problems.join("\n  "));
    process.exit(1);
  }
  return lines.join("\n");
}
