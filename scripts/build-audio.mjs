// Encrypts the read-aloud recording (the local renders in tts/full/) for
// the reader page, under the same key as public/transcript.enc.json, so one
// password opens the text, the PDF and the audio.
//
//   TRANSCRIPT_PASSWORD=... node scripts/build-audio.mjs
//
// For each section it encodes tts/full/NN-slug.wav to AAC (mono, 48 kb/s, in
// memory via a temporary file that is deleted), encrypts it with AES-256-GCM
// and writes public/audio/NN.bin: the 12-byte IV, then the ciphertext. It also
// works out when each transcript turn starts and ends in the audio, from the
// render's own timeline (one part per sentence, in script order), and writes
// that map encrypted to public/audio.enc.json:
//   { v: 1, files: [{ file: "02.bin", seconds }], turns: { "seg-4-1": [file index, start, end] },
//     sentences: { "seg-4-1": [[start, share], ...] } }
// where sentences lists, for a turn of several sentences, when each sentence
// after the first starts and how far into the turn's text it starts (the share
// of its letters before it), so the pages can highlight the sentence being read.
//
// With --map-only it rewrites only the map and keeps the existing .bin files
// (re-encrypting them would change every byte for nothing).
//
// It needs ffmpeg and the transcript source (to list the turns in each
// section the same way the render did). Run it again after a rerender or a new
// password; build-transcript.mjs keeps the salt while the password is
// unchanged, so the audio stays valid across transcript rebuilds.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { webcrypto as crypto } from "node:crypto";
import { gzipSync } from "node:zlib";
import { parse } from "../src/lib/transcript.ts";
import { outline } from "../src/lib/outline.ts";
import { withhold } from "./withhold.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const full = join(root, "tts/full");
const outDir = join(root, "public/audio");
const manifestOut = join(root, "public/audio.enc.json");
const transcriptEnc = join(root, "public/transcript.enc.json");
const source = resolve(
  root,
  process.env.TRANSCRIPT_SOURCE ??
    join(process.env.WORKSHOP ?? "../../../Workshop", "cases/doe-v-bonnell/2026-10-02-hearing-transcript.txt"),
);
const password = process.env.TRANSCRIPT_PASSWORD;
const BITRATE = "48k";
const MAP_ONLY = process.argv.includes("--map-only");

const fail = (msg) => {
  console.error(`audio: ${msg}`);
  process.exit(1);
};
if (!password) fail("set TRANSCRIPT_PASSWORD");
if (!existsSync(transcriptEnc)) fail("no public/transcript.enc.json; run the transcript build first");
if (!existsSync(source)) fail(`transcript source not found at ${source}`);

// The transcript's key: same password, same salt, checked by decrypting it.
const env = JSON.parse(readFileSync(transcriptEnc, "utf8"));
const b = (s) => Buffer.from(s, "base64");
const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
const key = await crypto.subtle.deriveKey(
  { name: "PBKDF2", hash: "SHA-256", salt: b(env.salt), iterations: env.iterations },
  base,
  { name: "AES-GCM", length: 256 },
  false,
  ["encrypt", "decrypt"],
);
try {
  await crypto.subtle.decrypt({ name: "AES-GCM", iv: b(env.iv) }, key, b(env.ciphertext));
} catch {
  fail("TRANSCRIPT_PASSWORD doesn't open public/transcript.enc.json");
}
const encrypt = async (bytes) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, ciphertext: new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes)) };
};

// The turns in each section, as the render picked them.
const SPOKEN = new Set(["speech", "qa", "note", "heading", "unknown"]);
const pos = (ref) => {
  const [p, l] = ref.split(":").map(Number);
  return p * 100 + l;
};
const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
const segments = parse(withhold(readFileSync(source, "utf8").replace(/\r\n?/g, "\n"))).segments;
const pick = (from, to, exclusive) =>
  segments.filter((s) => {
    const p = pos(s.start);
    return SPOKEN.has(s.kind) && s.text && p >= pos(from) && (exclusive ? p < pos(to) : p <= pos(to));
  });

/** Letters and digits only, for matching the script against the render's parts. */
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const files = [];
const turns = {};
const sentences = {};
let problems = 0;
mkdirSync(outDir, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), "doe-v-bonnell-audio-"));
try {
  for (let i = 0; i < outline.length; i++) {
    const nn = String(i + 1).padStart(2, "0");
    const name = `${nn}-${slug(outline[i].title)}`;
    const wav = join(full, `${name}.wav`);
    const info = join(full, `${name}.json`);
    const turnsHere = pick(outline[i].ref, outline[i + 1]?.ref ?? "999:99", !!outline[i + 1]);
    if (!existsSync(wav)) {
      if (turnsHere.length) fail(`${name}: has ${turnsHere.length} turns but no recording`);
      continue;
    }
    const render = JSON.parse(readFileSync(info, "utf8"));
    // One "[voice(direction)] text" run per turn, blank lines between.
    const runs = render.text.split(/\n\n+/).map((r) => {
      const m = /^\[([^\]()]+)(?:\([^)]*\))?\]\s*([\s\S]*)$/.exec(r.trim());
      return m ? { voice: m[1], text: m[2] } : { voice: "", text: r };
    });
    if (runs.length !== turnsHere.length) fail(`${name}: ${runs.length} runs in the render, ${turnsHere.length} turns in the transcript`);

    const fileIndex = files.length;
    const parts = render.segments;
    let p = 0;
    runs.forEach((run, k) => {
      const want = norm(run.text);
      const first = p;
      let got = "";
      while (p < parts.length && got.length < want.length) got += norm(parts[p++].text);
      if (got !== want || parts.slice(first, p).some((x) => x.who !== run.voice)) {
        problems++;
        console.warn(`audio: ${name}: turn ${turnsHere[k].id} doesn't line up with parts ${first}-${p - 1}`);
      }
      if (p > first) turns[turnsHere[k].id] = [fileIndex, parts[first].start, parts[p - 1].end];
      if (p - first > 1) {
        const lens = parts.slice(first, p).map((x) => norm(x.text).length);
        const total = lens.reduce((a, n) => a + n, 0) || 1;
        let before = 0;
        sentences[turnsHere[k].id] = lens.slice(1).map((_, j) => {
          before += lens[j];
          return [parts[first + j + 1].start, Number((before / total).toFixed(4))];
        });
      }
    });
    if (p !== parts.length) {
      problems++;
      console.warn(`audio: ${name}: ${parts.length - p} parts left over`);
    }

    const file = `${nn}.bin`;
    if (MAP_ONLY) {
      if (!existsSync(join(outDir, file))) fail(`${file}: missing; build without --map-only`);
      files.push({ file, seconds: render.seconds });
      continue;
    }
    const m4a = join(scratch, `${nn}.m4a`);
    const ff = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-ac", "1", "-c:a", "aac", "-b:a", BITRATE, "-movflags", "+faststart", m4a], {
      stdio: ["ignore", "inherit", "inherit"],
    });
    if (ff.status !== 0) fail(`${name}: ffmpeg failed`);
    const { iv, ciphertext } = await encrypt(readFileSync(m4a));
    rmSync(m4a);
    writeFileSync(join(outDir, file), Buffer.concat([iv, ciphertext]));
    files.push({ file, seconds: render.seconds });
    console.log(`audio: ${file} ${name}, ${(render.seconds / 60).toFixed(1)} min, ${(ciphertext.length / 1e6).toFixed(1)} MB, ${runs.length} turns`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
if (problems) fail(`${problems} alignment problems, nothing replaced but the .bin files`);

// Files from an earlier build that this one didn't write.
for (const f of readdirSync(outDir)) if (!files.some((x) => x.file === f)) rmSync(join(outDir, f));

const plain = gzipSync(new TextEncoder().encode(JSON.stringify({ v: 1, files, turns, sentences })), { level: 9 });
const { iv, ciphertext } = await encrypt(plain);
writeFileSync(
  manifestOut,
  JSON.stringify({
    v: 1,
    kdf: env.kdf,
    iterations: env.iterations,
    cipher: env.cipher,
    compression: "gzip",
    salt: env.salt,
    iv: Buffer.from(iv).toString("base64"),
    ciphertext: Buffer.from(ciphertext).toString("base64"),
  }) + "\n",
);
const minutes = files.reduce((n, f) => n + f.seconds, 0) / 60;
console.log(`audio: ${files.length} files, ${minutes.toFixed(1)} min, ${Object.keys(turns).length} turns timed (${Object.keys(sentences).length} by sentence), map in public/audio.enc.json`);
