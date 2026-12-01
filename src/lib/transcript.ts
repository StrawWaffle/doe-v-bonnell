// Parses the court reporter's transcript of the October 2, 2026 hearing (one
// line per transcript line as "page:line text", pages 1-101) into pages and
// lines, and on top of those into segments (one speaker's turn) and sections.
// Runs at build time only, from scripts/build-transcript.mjs, which reads the
// text from outside the repo and encrypts the result. The browser imports
// types from here, never values.

import { frontMatter, outline, overrides } from "./outline.ts";

export const LINES_PER_PAGE = 25;
/** A withheld span, with the label shown in its place: "[[withheld:Witness A]]". */
const WITHHELD = /\[\[withheld:([^\]]+)\]\]/;

// ---------------------------------------------------------------- types

export type Part = { t: "text"; s: string } | { t: "withheld"; label: string };

export interface Line {
  page: number;
  line: number;
  /** "34:18" */
  ref: string;
  /** Anchor id, "p34l18" */
  id: string;
  /** blank: an empty line in the transcript. */
  state: "text" | "blank";
  /** The line as printed, with withheld spans as [[withheld:label]]. */
  raw: string;
  /** The line without its speaker marker, split around withheld spans. */
  parts: Part[];
}

export interface Page {
  n: number;
  /** Running header printed at the top of the page, if any. */
  header?: string;
  lines: Line[];
}

export type Role = "court" | "deputy" | "reporter" | "attorney" | "witness" | "none" | "unknown";

/** Which side of the case a speaker is on; drives position, edge and badge shape. */
export type Side = "plaintiff" | "defense" | "court" | "staff" | "none";

export interface Speaker {
  key: string;
  name: string;
  role: Role;
  side: Side;
  /** Badge text. */
  initials: string;
  /** Who they are, for the legend and screen readers: "plaintiff's counsel". */
  description: string;
}

export type Kind =
  | "speech" // THE COURT:, MR. LAGE:, THE WITNESS: ...
  | "qa" // Q. or A. inside an examination
  | "by" // BY MR. LAGE:
  | "heading" // DIRECT EXAMINATION
  | "note" // (Pause in proceedings.), the oath, the reporter's certificate
  | "front" // caption, appearances and index (pages 1-3), one segment per page
  | "unknown"; // text with no speaker the parser could find (none expected)

export interface Segment {
  /** Stable id from the first line: "seg-34-18". */
  id: string;
  index: number;
  kind: Kind;
  /** The marker as the transcript prints it: "THE COURT", "Q.", "BY MR. LAGE:". */
  label: string;
  speaker: Speaker;
  qa?: "Q" | "A";
  /** Set when the speaker was inferred rather than read from the line. */
  inferred?: string;
  lines: Line[];
  /** Clean text for reading aloud: lines joined, no refs, withheld spans read as their label. */
  text: string;
  start: string;
  end: string;
  /** The examination this segment is part of, if any. */
  exam?: { type: string; examiner: string; witness: string };
}

/**
 * Who runs a section, for the Exchange layout: in an examination the
 * examiner (lead) and the witness; in argument the arguing lawyer (lead).
 * Procedural parts have neither.
 */
export type SectionMode = "exam" | "argument" | "procedural";

export interface Section {
  id: string;
  title: string;
  level: 1 | 2;
  start: string;
  segmentId: string;
  mode: SectionMode;
  /** transcript: the reporter's heading; site: added by this site. */
  source: "transcript" | "site";
  /** Speaker key of the examiner or arguing lawyer. */
  lead?: string;
  /** Speaker key of the witness, in an examination. */
  witness?: string;
  children: Section[];
}

// ------------------------------------------------------------- speakers

const speakers = {
  court: { key: "court", name: "The Court", role: "court", side: "court", initials: "Ct", description: "Judge Jacqueline Becerra" },
  deputy: { key: "deputy", name: "The courtroom deputy", role: "deputy", side: "staff", initials: "Dp", description: "courtroom deputy" },
  reporter: { key: "reporter", name: "The court reporter", role: "reporter", side: "staff", initials: "Rp", description: "court reporter" },
  lage: { key: "lage", name: "Mr. Lage", role: "attorney", side: "plaintiff", initials: "GL", description: "plaintiff's counsel" },
  peters: { key: "peters", name: "Ms. Schlump Peters", role: "attorney", side: "plaintiff", initials: "SP", description: "plaintiff's counsel" },
  brettler: { key: "brettler", name: "Mr. Brettler", role: "attorney", side: "defense", initials: "AB", description: "defense counsel" },
  bonnell: { key: "bonnell", name: "Steven Bonnell", role: "witness", side: "defense", initials: "SB", description: "defendant, testifying" },
  pena: { key: "pena", name: "Jesús Peña", role: "witness", side: "plaintiff", initials: "JP", description: "plaintiff's forensic expert, testifying" },
  none: { key: "none", name: "", role: "none", side: "none", initials: "", description: "" },
  unknown: { key: "unknown", name: "Unattributed", role: "unknown", side: "none", initials: "?", description: "no speaker marked" },
} satisfies Record<string, Speaker>;

export const speakerList: Speaker[] = Object.values(speakers);

/** Surname as the transcript prints it (MR. LAGE, BY MR. BRETTLER) to speaker. */
const attorneys: [string, Speaker][] = [
  ["LAGE", speakers.lage],
  ["BRETTLER", speakers.brettler],
  ["SCHLUMP", speakers.peters],
];

/** Witness named in a page's running header ("DIRECT EXAMINATION OF JESUS PENA"). */
function witnessFromHeader(header: string): Speaker | undefined {
  if (/BONNELL/.test(header)) return speakers.bonnell;
  if (/PENA|PEÑA/.test(header)) return speakers.pena;
  return undefined;
}

function attorneyFrom(word: string): Speaker | undefined {
  return attorneys.find(([surname]) => word.startsWith(surname))?.[1];
}

// --------------------------------------------------------------- pages

function parsePages(text: string): Page[] {
  const pages = new Map<number, Page>();
  let current: Page | undefined;
  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    const head = /^## p(\d+)\s*(.*)$/.exec(rawLine);
    if (head) {
      current = { n: Number(head[1]), header: head[2]!.trim() || undefined, lines: [] };
      pages.set(current.n, current);
      continue;
    }
    if (rawLine.startsWith("## ")) continue; // the file's own preamble
    const m = /^(\d+):(\d+) ?(.*)$/.exec(rawLine);
    if (!m || !current) continue;
    const page = Number(m[1]);
    const line = Number(m[2]);
    if (page !== current.n) throw new Error(`Line ${page}:${line} is under page ${current.n}`);
    const body = m[3]!.replace(/\s+$/, "");
    current.lines.push(makeLine(page, line, body === "" ? "blank" : "text", body));
  }

  // Every page from 1 to the last one, every line from 1 to 25.
  const last = Math.max(...pages.keys());
  const out: Page[] = [];
  for (let n = 1; n <= last; n++) {
    const page = pages.get(n);
    if (!page) throw new Error(`Page ${n} is missing`);
    const have = new Map(page.lines.map((l) => [l.line, l]));
    page.lines = Array.from({ length: LINES_PER_PAGE }, (_, i) => {
      const l = have.get(i + 1);
      if (!l) throw new Error(`Line ${n}:${i + 1} is missing`);
      return l;
    });
    out.push(page);
  }
  return out;
}

function makeLine(page: number, line: number, state: Line["state"], text: string): Line {
  return { page, line, ref: `${page}:${line}`, id: `p${page}l${line}`, state, raw: text, parts: splitParts(text) };
}

function splitParts(text: string): Part[] {
  const parts: Part[] = [];
  // split() with a capture group alternates text, label, text, label, ...
  text.split(WITHHELD).forEach((s, i) => {
    if (i % 2 === 1) parts.push({ t: "withheld", label: s });
    else if (s) parts.push({ t: "text", s });
  });
  return parts;
}

/** Drops the first `n` characters of a line's text (its speaker marker). */
function stripMarker(line: Line, n: number) {
  line.parts = splitParts(line.raw.slice(n).replace(/^\s+/, ""));
}

// ------------------------------------------------------------ segments

const SPEAKER = /^(THE COURT(?:ROOM DEPUTY)?|THE WITNESS|THE STENOGRAPHER|(?:MR|MS)\.\s+[A-Z][A-Z' -]*?)\s*:/;
const BY = /^BY\s+(?:MR|MS)\.\s+([A-Z]+)/;
const HEADING = /^(DIRECT|CROSS|REDIRECT|RECROSS)\s*-?\s*EXAMINATION\s*$/;
const QA = /^\+?([QA])(?:[.:;]|Y?(?=\s{2,})|$)\s*/;
const WITNESS_INTRO = /^[A-Z][A-Z .'-]+,(?: [A-Z.]+,)?\s*$/;

export interface Parsed {
  pages: Page[];
  segments: Segment[];
  sections: Section[];
  /** Segments whose speaker couldn't be read or inferred. */
  unattributed: Segment[];
  stats: { pages: number; textLines: number; blankLines: number; withheld: number };
}

export function parse(text: string): Parsed {
  const pages = parsePages(text);
  const all = pages.flatMap((p) => p.lines);
  const headerOf = (n: number) => pages[n - 1]?.header ?? "";

  const segments: Segment[] = [];
  let seg: Segment | undefined;

  // Examination state, set by headings and BY lines.
  let examType: string | undefined;
  let examiner: Speaker | undefined;
  let witness: Speaker | undefined;

  const open = (line: Line, kind: Kind, label: string, speaker: Speaker, extra: Partial<Segment> = {}) => {
    seg = {
      id: `seg-${line.page}-${line.line}`,
      index: segments.length,
      kind,
      label,
      speaker,
      lines: [line],
      text: "",
      start: line.ref,
      end: line.ref,
      ...(examType && examiner && witness ? { exam: { type: examType, examiner: examiner.key, witness: witness.key } } : {}),
      ...extra,
    };
    segments.push(seg);
  };

  for (const line of all) {
    // Caption, appearances and index: one segment per page.
    const front = frontMatter[line.page];
    if (front) {
      if (line.line === 1) open(line, "front", front, speakers.none);
      else seg!.lines.push(line);
      continue;
    }
    if (line.state === "blank") {
      if (seg) seg.lines.push(line);
      else open(line, "unknown", "", speakers.unknown);
      continue;
    }

    const body = line.raw.replace(/\s+/g, " ").trim();
    const override = overrides[line.ref];

    if (override) {
      if (override.as === "note") {
        open(line, "note", override.label ?? "", speakers.none);
      } else if (override.as === "witness") {
        const m = SPEAKER.exec(line.raw.replace(/\s+/g, " "));
        if (!m || !witness) throw new Error(`${line.ref}: override witness needs a speaker line during an examination`);
        open(line, "speech", m[1]!, witness, { inferred: override.why });
        stripMarker(line, line.raw.indexOf(":") + 1);
      } else {
        const speaker = override.as === "Q" ? examiner : witness;
        if (!speaker) throw new Error(`${line.ref}: override ${override.as} outside an examination`);
        open(line, "qa", `${override.as}.`, speaker, { qa: override.as, inferred: override.why });
        const m = QA.exec(line.raw);
        if (m) stripMarker(line, m[0].length);
      }
      continue;
    }

    let m: RegExpExecArray | null;
    if ((m = HEADING.exec(body))) {
      examType = m[1]!;
      examiner = undefined;
      // The witness is named in the running header of this page or the next.
      witness = witnessFromHeader(headerOf(line.page)) ?? witnessFromHeader(headerOf(line.page + 1)) ?? witness;
      if (!witness) throw new Error(`${line.ref}: can't tell who is being examined`);
      open(line, "heading", body.replace(/\s*-\s*/, "-"), speakers.none);
      seg = undefined; // a heading is one line
      continue;
    }
    if ((m = BY.exec(body))) {
      const who = attorneyFrom(m[1]!);
      if (!who) throw new Error(`${line.ref}: unknown examining attorney "${m[1]}"`);
      examiner = who;
      open(line, "by", `BY ${who === speakers.peters ? "MS." : "MR."} ${m[1]!.replace(/(LAGE|BRETTLER).*/, "$1")}:`, who);
      seg = undefined;
      continue;
    }
    if ((m = SPEAKER.exec(line.raw.replace(/\s+/g, " ")))) {
      const tag = m[1]!;
      let speaker: Speaker | undefined;
      if (tag === "THE COURT") speaker = speakers.court;
      else if (tag === "THE COURTROOM DEPUTY") speaker = speakers.deputy;
      else if (tag === "THE STENOGRAPHER") speaker = speakers.reporter;
      else if (tag === "THE WITNESS") {
        // Before the examination starts (the oath) the witness is named in
        // the running header of this page or the next.
        speaker = witness ?? witnessFromHeader(headerOf(line.page)) ?? witnessFromHeader(headerOf(line.page + 1)) ?? speakers.unknown;
      }
      else speaker = attorneyFrom(tag.replace(/^M[RS]\.\s+/, ""));
      if (!speaker) throw new Error(`${line.ref}: unknown speaker "${tag}"`);
      open(line, "speech", tag, speaker);
      const colon = line.raw.indexOf(":");
      stripMarker(line, colon + 1);
      continue;
    }
    if ((m = QA.exec(line.raw)) && examiner && witness) {
      const qa = m[1] as "Q" | "A";
      open(line, "qa", `${qa}.`, qa === "Q" ? examiner : witness, { qa });
      stripMarker(line, m[0].length);
      continue;
    }
    if (body.startsWith("(")) {
      if (/^\(Witness excused/.test(body)) {
        examType = examiner = witness = undefined;
      }
      open(line, "note", "", speakers.none);
      continue;
    }
    if (WITNESS_INTRO.test(body)) {
      open(line, "note", "", speakers.none);
      continue;
    }
    // A continuation line.
    if (seg && seg.kind !== "heading" && seg.kind !== "by") {
      seg.lines.push(line);
    } else {
      open(line, "unknown", "", speakers.unknown);
    }
  }

  for (const s of segments) {
    s.end = s.lines[s.lines.length - 1]!.ref;
    s.text = cleanText(s);
  }

  // Sections from the outline.
  const byStart = new Map(segments.map((s) => [s.start, s]));
  const sections: Section[] = [];
  for (const entry of outline) {
    const s = byStart.get(entry.ref);
    if (!s) throw new Error(`Outline: ${entry.ref} ("${entry.title}") is not the start of a segment`);
    if (entry.exam && !(s.kind === "heading" && s.label.startsWith(entry.exam))) {
      throw new Error(`Outline: ${entry.ref} is not a ${entry.exam} EXAMINATION heading`);
    }
    const section: Section = {
      id: slug(entry.title, entry.ref),
      title: entry.title,
      level: entry.level,
      start: entry.ref,
      segmentId: s.id,
      mode: entry.mode,
      source: entry.source,
      ...(entry.lead ? { lead: entry.lead } : {}),
      ...(entry.witness ? { witness: entry.witness } : {}),
      children: [],
    };
    for (const k of [entry.lead, entry.witness]) if (k && !(k in speakers)) throw new Error(`Outline: unknown speaker "${k}"`);
    if (entry.mode === "exam" && !(entry.lead && entry.witness)) throw new Error(`Outline: ${entry.ref} needs a lead and a witness`);
    if (entry.mode === "argument" && !entry.lead) throw new Error(`Outline: ${entry.ref} needs a lead`);
    if (entry.level === 1 || sections.length === 0) sections.push(section);
    else sections[sections.length - 1]!.children.push(section);
  }

  return {
    pages,
    segments,
    sections,
    unattributed: segments.filter((s) => s.kind === "unknown"),
    stats: {
      pages: pages.length,
      textLines: all.filter((l) => l.state === "text").length,
      blankLines: all.filter((l) => l.state === "blank").length,
      withheld: all.reduce((n, l) => n + l.parts.filter((p) => p.t === "withheld").length, 0),
    },
  };
}

function cleanText(s: Segment): string {
  // Headings and BY lines are read from their meaning, not their letters.
  if (s.kind === "front") return "";
  if (s.kind === "heading") return s.label.charAt(0) + s.label.slice(1).toLowerCase() + ".";
  if (s.kind === "by") return `By ${s.speaker.name}.`;
  return s.lines
    .filter((l) => l.state === "text")
    .map((l) => l.parts.map((p) => (p.t === "text" ? p.s : p.label)).join(""))
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:?!])/g, "$1")
    .trim();
}

function slug(title: string, ref: string): string {
  const base = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base}-${ref.replace(":", "-")}`;
}

// -------------------------------------------------------------- payload
// What the browser gets once it has decrypted the transcript. Kept compact:
// page and line numbers are in the ids, the parser's working state is not.

export interface PayloadLine {
  id: string;
  ref: string;
  /** t: text, b: blank line */
  s: "t" | "b";
  parts?: Part[];
  /** Set on line 1 of each page: the page number. */
  page?: number;
}

export interface PayloadSegment {
  type: "segment";
  id: string;
  kind: Kind;
  label: string;
  speaker: string;
  qa?: "Q" | "A";
  inferred?: string;
  text: string;
  start: string;
  end: string;
  exam?: Segment["exam"];
  lines: PayloadLine[];
}

export interface PayloadSection {
  id: string;
  title: string;
  level: 1 | 2;
  start: string;
  segmentId: string;
  mode: SectionMode;
  source: "transcript" | "site";
  lead?: string;
  witness?: string;
  children: PayloadSection[];
}

export interface Payload {
  version: 1;
  speakers: Speaker[];
  blocks: PayloadSegment[];
  sections: PayloadSection[];
  stats: Parsed["stats"] & { segments: number; unattributed: string[] };
}

function payloadLine(l: Line): PayloadLine {
  const out: PayloadLine = { id: l.id, ref: l.ref, s: l.state === "text" ? "t" : "b" };
  if (l.state === "text") out.parts = l.parts;
  if (l.line === 1) out.page = l.page;
  return out;
}

export function toPayload(p: Parsed): Payload {
  return {
    version: 1,
    speakers: speakerList,
    blocks: p.segments.map((seg) => ({
      type: "segment",
      id: seg.id,
      kind: seg.kind,
      label: seg.label,
      speaker: seg.speaker.key,
      ...(seg.qa ? { qa: seg.qa } : {}),
      ...(seg.inferred ? { inferred: seg.inferred } : {}),
      text: seg.text,
      start: seg.start,
      end: seg.end,
      ...(seg.exam ? { exam: seg.exam } : {}),
      lines: seg.lines.map(payloadLine),
    })),
    sections: p.sections,
    stats: { ...p.stats, segments: p.segments.length, unattributed: p.unattributed.map((s) => s.start) },
  };
}
