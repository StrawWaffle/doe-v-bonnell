# Doe v. Bonnell

Writeups about Doe v. Bonnell, No. 1:25-cv-20757 (S.D. Fla.). Astro +
TypeScript, built for GitHub Pages at https://strawwaffle.dev/doe-v-bonnell/.

- `/`: a reader for the court reporter's transcript of the October 2, 2026
  hearing (pages 1–101; the filed copy, ECF 313, is restricted until
  February 17, 2027), behind a password.
- `/hashing-review/`: the review of Jesús Peña's hashing opinions. Its
  "Tr. page:line" citations link to the reader at its absolute address (so
  the rentry copy works too); on this site they become same-origin links to
  the line or range anchors
  (`#p34l18`, `#p58l21-p59l8`), and each has its own id (`#tr-58-21`) that
  the reader's footnotes link back to.

## The transcript stays encrypted

The transcript's text is never in the repo or the built site. At build
time `scripts/build-transcript.mjs` reads it from outside the repo, withholds
the spans in `scripts/redactions.json` (names and initials of protected
people and non-parties, and the reporter's email, given by position, never
by text), parses it with
`src/lib/transcript.ts` and encrypts the result: AES-256-GCM with a key from
PBKDF2-SHA256 (600,000 iterations, random salt). Only the ciphertext,
`public/transcript.enc.json`, is committed. The page asks for the password
and decrypts in the browser. The derived key is remembered in localStorage
for 30 days, tied to the ciphertext's salt (a new ciphertext asks again);
"Lock" forgets it.

```sh
npm install
TRANSCRIPT_PASSWORD=... npm run build   # regenerates public/transcript.enc.json, then builds
npm run build                           # no password: keeps the committed ciphertext as it is
node scripts/build-transcript.mjs --check   # parse only and print counts
```

The source defaults to the Workshop copy
(`../../../Workshop/cases/doe-v-bonnell/2026-10-02-hearing-transcript.txt`,
one line per transcript line as `page:line text`);
set `TRANSCRIPT_SOURCE` to use another file. Without a password and without a
ciphertext file the page says the transcript isn't available. CI has neither
the source nor the password and publishes the committed ciphertext.

## The reporter's PDF

The same build redacts the court reporter's PDF (all 114 pages, word index
included) with `scripts/redact-source.py` and encrypts it under the same key
to `public/source.enc.json`; `/source/` shows it with pdf.js, and the reader's
page marks link to it (`source/#page=37`). The script boxes each span in
`redactions.json` with its label, boxes the word index's entries for withheld
words, removes the metadata, then reads the saved file back and fails the
build if any withheld word is still in its text. The text under a box is
removed, the rest of the text layer stays. It needs Python with PyMuPDF
(`pip install pymupdf`); set `PYTHON` if it isn't `py` (Windows) or
`python3`, and `TRANSCRIPT_PDF` to use another PDF than the Workshop copy
(`2026-10-02-hearing-transcript.pdf` next to the text).

## The recording

Read aloud plays a recording by default: generated voices, one per speaker,
rendered locally with a speech server, outside this repo, into the
git-ignored `tts/full/` (one WAV and its sentence timeline per section).
`scripts/build-audio.mjs` takes the renders in `tts/full/`, encodes each
section to AAC (mono, 48 kb/s) and encrypts it under the transcript's key to
`public/audio/NN.bin` (12-byte IV, then ciphertext). It also lines the
render's sentence timeline up with the transcript's turns and writes that map,
encrypted, to `public/audio.enc.json`; it fails if any turn doesn't line up.
In the page, `src/scripts/recorded.ts` (`RecordedVoice`) fetches and decrypts a
section's file when it's needed (and the next one ahead of time) and plays turn
by turn through the same `Reader`. The reading options can switch to the
browser's voices.

The map also has, for each turn of several sentences, when each sentence
starts and how far into the turn's text it starts. `src/scripts/sentences.ts`
uses that to highlight the sentence being read (with the CSS Custom Highlight
API, so the page isn't changed). The spoken text and the shown text differ a
little (numbers spelled out, speaker labels), so each sentence is placed at its
share of the shown text and moved to the nearest sentence end. The PDF page
reads aloud too (`src/scripts/pdf-reading.ts`): it decrypts the transcript for
the turns and their page:line refs, finds each line in pdf.js's text layer by
its number in the margin, and marks the turn and the sentence there.

```sh
TRANSCRIPT_PASSWORD=... npm run audio   # after a rerender, or a new password
TRANSCRIPT_PASSWORD=... npm run audio -- --map-only   # only the map; keeps the .bin files
```

The audio stays valid across transcript builds while the password is
unchanged, since the build keeps the salt. A new password needs `npm run
audio` again.

`npm run sync` copies the hashing review from the Workshop to
`src/data/hashing-review.md`. The review is public already.

## Layout

- `src/lib/transcript.ts`: the parser. Pages and lines, then segments (one
  speaker's turn: the Court, an attorney, the witness, Q. and A. with the
  examining attorney and witness tracked from the headings and BY lines),
  front matter (pp. 1–3) and sections. It fails the build if a page or line
  is missing.
- `src/lib/outline.ts`: what the parser can't work out by itself: the table
  of contents, the front-matter pages and the certificate. Each heading says
  whether it is the court reporter's (`source: "transcript"`, the five
  examination headings in the index's wording) or written for the site
  (`source: "site"`); the reader shows site headings and the pinned zone
  labels in italics with a dagger and "added by this site" for screen
  readers.
- `src/scripts/reader.ts`: `Reader` (ordered segments, current position,
  next/prev, highlight, play/pause/stop) and the `Voice` interface, with
  `WebSpeechVoice` on the browser's speech synthesis: a voice per speaker
  where the browser has several (`makeVoiceMap`, pitch as a fallback), turns
  read one at a time and long ones split into sentences (Chrome stops long
  utterances). The controls hide where there is no speech synthesis.
- Layouts: **Exchange** (default) puts the lawyer running a part (examining
  or arguing) on their party's side, plaintiff left and defense right (the
  Court left when it questions a witness), facing the witness or the Court;
  the Court's rulings sit in the middle and anyone else is a smaller
  interjection. **Examiner left** is the same with the lawyer running the
  part always on the left. Each examination or argument is a band in the
  colour of the side running it, labelled in words: stripes (default; ⟋
  plaintiff, ⟍ defense, vertical for the Court), a tint, or none. Who runs
  each part is set in `src/lib/outline.ts` (`mode`, `lead`, `witness`).
  **By party** (`chat`) puts the plaintiff's side left and the defense right
  throughout; script and compact are in the options panel.
- `src/scripts/options.ts`: reading options (layout exchange/examiner/chat/script/compact, section background,
  colours, badges, text size, line numbers, announcing speakers, speed),
  kept in localStorage.
- `src/lib/citations.ts`, `src/lib/cite-ids.mjs`: footnote data built from
  the review at build time (its own sentences, so it ships in the clear), and
  the ids both pages share. `node scripts/check-citations.mjs` prints it.
- `src/scripts/footnotes.ts`: the footnote popover (hover, focus, tap, Esc).
- `src/scripts/unlock.ts`, `render.ts`, `transcript-page.ts`: decrypt,
  render, wire up the page. `recorded.ts`: the recorded voice.
  `sentences.ts`: the sentence being read. `source-page.ts`,
  `pdf-reading.ts`: the PDF page and reading aloud on it.

## Speaker colours

Colour marks the role, and never alone: every turn also has the name, badge
initials, and a badge shape and edge for the side (plaintiff's side round
with a solid edge, on the left in chat; defense square with a double edge, on
the right; the Court eight-sided with a rule on top, in the middle; court
staff dashed). Plaintiff's counsel orange, defense counsel blue, the witness
on the stand teal (the two witnesses never overlap), the Court neutral grey.

Checked with the dataviz skill's `validate_palette.js --pairs all` on the
three hues, which pass every check in both themes (light, on `#faf8f4`:
`#e0621f,#2f84e6,#00a383`, worst CVD ΔE 12.5, worst normal-vision ΔE 19.7,
all ≥ 3:1; dark, on `#171513`: `#e76624,#338ced,#00a888`, worst CVD ΔE 12.8,
normal-vision 19.4). The Court's grey (`#5f5953` / `#c4bcb1`) is deliberately
neutral, so it fails only the chroma floor (and the dark band); against the
hues it clears the CVD and normal-vision checks. Badge text is AA on every
fill: dark ink `#161412`, white on the light-theme Court grey.
