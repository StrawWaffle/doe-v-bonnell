// Builds the encrypted transcript the reader page decrypts in the browser.
//
// Reads the court reporter's transcript of the October 2, 2026 hearing (the
// Workshop's page:line text, pages 1-101) from outside the repo, withholds the spans listed
// in scripts/redactions.json, parses it (src/lib/transcript.ts) and encrypts
// the result with AES-256-GCM under a key derived from TRANSCRIPT_PASSWORD
// with PBKDF2-SHA256. Only the ciphertext is written, to
// public/transcript.enc.json. The plaintext stays in memory.
//
//   TRANSCRIPT_PASSWORD=... npm run build
//   TRANSCRIPT_SOURCE=/path/to/transcript.txt   (default: the Workshop copy)
//   TRANSCRIPT_PDF=/path/to/transcript.pdf      (default: the Workshop copy)
//   PYTHON=python3                              (default: py on Windows, python3 elsewhere)
//
// It also redacts the court reporter's PDF the same way (scripts/redact-source.py,
// which needs PyMuPDF) and encrypts it under the same key to
// public/source.enc.json, so the redacted original can be checked against the
// reader. The unredacted PDF is only ever read; the redacted one is written to a
// temporary file and deleted once encrypted.
//   node scripts/build-transcript.mjs --check       (parse only, print counts, write nothing)
//
// Without TRANSCRIPT_PASSWORD nothing is generated: the build keeps an
// existing ciphertext file if there is one (as CI does, since it has no
// source), and the page shows the transcript as not available if there isn't.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { webcrypto as crypto } from "node:crypto";
import { gzipSync } from "node:zlib";
import { parse, toPayload } from "../src/lib/transcript.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public/transcript.enc.json");
const source = resolve(
  root,
  process.env.TRANSCRIPT_SOURCE ??
    join(process.env.WORKSHOP ?? "../../../Workshop", "cases/doe-v-bonnell/2026-10-02-hearing-transcript.txt"),
);
const sourcePdf = resolve(
  root,
  process.env.TRANSCRIPT_PDF ??
    join(process.env.WORKSHOP ?? "../../../Workshop", "cases/doe-v-bonnell/2026-10-02-hearing-transcript.pdf"),
);
const sourceOut = join(root, "public/source.enc.json");
const ITERATIONS = 600_000;
const check = process.argv.includes("--check");
const password = process.env.TRANSCRIPT_PASSWORD;

if (!check && !password) {
  console.log(
    existsSync(out)
      ? "transcript: TRANSCRIPT_PASSWORD not set, keeping the existing public/transcript.enc.json"
      : "transcript: TRANSCRIPT_PASSWORD not set and no ciphertext, the page will show the transcript as not available",
  );
  process.exit(0);
}
if (!existsSync(source)) {
  console.error(`transcript: source not found at ${source} (set TRANSCRIPT_SOURCE or WORKSHOP)`);
  process.exit(1);
}

const text = withhold(readFileSync(source, "utf8").replace(/\r\n?/g, "\n"));
const parsed = parse(text);
const payload = toPayload(parsed);

const s = payload.stats;
console.log(
  `transcript: ${s.pages} pages, ${s.segments} segments, ${payload.sections.length} sections (${payload.sections.reduce((n, x) => n + x.children.length, 0)} subsections), ` +
    `${s.textLines} text lines, ${s.blankLines} blank, ${s.withheld} spans withheld, ` +
    `${s.unattributed.length} unattributed segments${s.unattributed.length ? ` (${s.unattributed.join(", ")})` : ""}`,
);
if (check) process.exit(0);

// Compressed before encryption: ciphertext doesn't compress in transit.
const plain = gzipSync(new TextEncoder().encode(JSON.stringify(payload)), { level: 9 });
const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
const deriveKey = (salt) =>
  crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );

// Readers keep the derived key for 30 days, tied to the salt. Reusing the
// previous salt while the password is unchanged keeps them unlocked across
// releases; a new password (the old file no longer decrypts) gets a new salt,
// which asks everyone again. The IV is fresh on every build, so no IV is ever
// reused under one key.
let salt = null;
if (existsSync(out)) {
  try {
    const prev = JSON.parse(readFileSync(out, "utf8"));
    const prevSalt = Buffer.from(prev.salt, "base64");
    if (prev.iterations === ITERATIONS) {
      const prevKey = await deriveKey(prevSalt);
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(prev.iv, "base64") }, prevKey, Buffer.from(prev.ciphertext, "base64"));
      salt = new Uint8Array(prevSalt);
    }
  } catch {
    // Another password or an unreadable file: start a new salt.
  }
}
console.log(salt ? "transcript: same password, keeping the salt so readers stay unlocked" : "transcript: new salt");
salt ??= crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const key = await deriveKey(salt);
const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
writeFileSync(
  out,
  JSON.stringify({ v: 1, kdf: "PBKDF2-SHA256", iterations: ITERATIONS, cipher: "AES-256-GCM", compression: "gzip", salt: b64(salt), iv: b64(iv), ciphertext: b64(ciphertext) }) + "\n",
);
console.log(`transcript: encrypted ${plain.length} bytes (gzip) to public/transcript.enc.json`);

// The redacted PDF, under the same key (so one unlock opens both) and its own IV.
if (!existsSync(sourcePdf)) {
  console.error(`source: PDF not found at ${sourcePdf} (set TRANSCRIPT_PDF or WORKSHOP)`);
  process.exit(1);
}
const scratch = mkdtempSync(join(tmpdir(), "doe-v-bonnell-"));
try {
  const redacted = join(scratch, "redacted.pdf");
  const python = process.env.PYTHON ?? (process.platform === "win32" ? "py" : "python3");
  const run = spawnSync(
    python,
    ["-P", join(root, "scripts/redact-source.py"), sourcePdf, source, join(root, "scripts/redactions.json"), redacted],
    { stdio: ["ignore", "inherit", "inherit"] },
  );
  if (run.status !== 0) {
    console.error("source: redaction failed, nothing written");
    process.exit(1);
  }
  const pdf = readFileSync(redacted);
  const sourceIv = crypto.getRandomValues(new Uint8Array(12));
  const sourceCipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: sourceIv }, key, pdf));
  writeFileSync(
    sourceOut,
    JSON.stringify({ v: 1, kdf: "PBKDF2-SHA256", iterations: ITERATIONS, cipher: "AES-256-GCM", salt: b64(salt), iv: b64(sourceIv), ciphertext: b64(sourceCipher) }) + "\n",
  );
  console.log(`source: encrypted the redacted PDF (${pdf.length} bytes) to public/source.enc.json`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

/** Replaces the spans in scripts/redactions.json with [[withheld:label]]. */
function withhold(text) {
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
