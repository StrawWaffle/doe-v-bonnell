// Turns the decrypted payload into the reader's DOM. Text goes in through
// textContent only.
//
// One DOM serves every layout (chat, script, compact); the layout is a
// data attribute on the container and CSS does the rest. Each turn carries
// its speaker three ways besides colour: the name label, the badge text and
// the badge shape / edge for the speaker's side.

import type { Part, Payload, PayloadLine, PayloadSection, PayloadSegment, Speaker } from "../lib/transcript";
import type { Citation } from "../lib/citations";
import type { ReaderSegment } from "./reader";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Badge: initials in a shape that stands for the speaker's side. Decorative for screen readers; the name is in the text. */
export function badge(speaker: Speaker, small = false): HTMLElement {
  const b = el("span", `badge side-${speaker.side} sp-${speaker.key}${small ? " small" : ""}`, speaker.initials);
  b.setAttribute("aria-hidden", "true");
  return b;
}

function refLink(line: PayloadLine) {
  const a = el("a", "ref", line.ref);
  a.href = `#${line.id}`;
  a.setAttribute("aria-label", `Link to ${line.ref}`);
  return a;
}

/** The page's start, linking to the same page of the redacted PDF. */
function pageMark(page: number) {
  const m = el("a", "pb", `p. ${page}`);
  m.id = `p${page}`;
  m.href = `${sourceBase}#page=${page}`;
  m.title = `Page ${page} in the court reporter's PDF`;
  return m;
}

/** Where the source PDF page lives; set by the page before rendering. */
let sourceBase = "source/";
export function setSourceBase(url: string) {
  sourceBase = url;
}

function parts(target: HTMLElement, list: Part[] = []) {
  for (const p of list) {
    if (p.t === "text") target.append(p.s);
    else {
      const w = el("span", "withheld", p.label);
      w.title = "Withheld by this site. The same label means the same person throughout.";
      target.append(w);
    }
  }
}

function footnoteButton(line: PayloadLine, cites: Citation[]): HTMLButtonElement {
  const b = el("button", "fn", "R");
  b.type = "button";
  b.dataset.cites = cites.map((c) => c.id).join(" ");
  b.dataset.line = line.ref;
  b.setAttribute("aria-expanded", "false");
  b.setAttribute(
    "aria-label",
    cites.length === 1 ? `The hashing review cites ${cites[0]!.ref}` : `The hashing review cites this line ${cites.length} times`,
  );
  return b;
}

function renderLine(line: PayloadLine, cites: Map<string, Citation[]>): HTMLElement {
  const span = el("span", "ln");
  span.id = line.id;
  span.dataset.ref = line.ref;
  span.append(refLink(line));
  const tx = el("span", "tx");
  if (line.s === "b") span.classList.add("blank");
  else parts(tx, line.parts);
  // The marker goes where the cited passage starts.
  const here = cites.get(line.ref);
  if (here) {
    span.classList.add("cited");
    span.append(footnoteButton(line, here), " ");
  }
  span.append(tx, " ");
  return span;
}

function rangeText(seg: PayloadSegment) {
  const [sp, sl] = seg.start.split(":");
  const [ep, el_] = seg.end.split(":");
  return seg.start === seg.end ? seg.start : sp === ep ? `${sp}:${sl}–${el_}` : `${seg.start}–${seg.end}`;
}

const SPOKEN_KINDS = new Set(["speech", "qa", "note", "heading", "unknown"]);

// ------------------------------------------------------------ Exchange
// In the Exchange layouts a turn's position comes from its role in the
// section, not only from the speaker's party. In an examination the examiner
// faces the witness; in argument the arguing lawyer faces the Court. Anyone
// else speaking is an interjection: co-counsel stays with the lead, opposing
// counsel sits on the other side. Procedural parts use party sides.
//
// Two variants:
//   led       (the "Exchange" layout) the lead sits on their party's side:
//             plaintiff's counsel and the Court on the left, defense counsel
//             on the right, and whoever faces them on the other side.
//   examiner  ("Examiner left") the lead is always on the left.

export type Pos = "left" | "right" | "center";
export type Variant = "led" | "examiner";

const SIDE_WORD: Record<string, string> = { plaintiff: "plaintiff", defense: "defense", court: "the Court" };
const other = (p: Pos): Pos => (p === "left" ? "right" : "left");

function partyPos(speaker: Speaker): Pos {
  return speaker.side === "plaintiff" ? "left" : speaker.side === "defense" ? "right" : "center";
}

export function exchangePos(
  seg: PayloadSegment,
  speaker: Speaker,
  section: PayloadSection | undefined,
  who: Map<string, Speaker>,
  variant: Variant,
): { pos: Pos; interject: boolean } {
  const neutral = seg.kind === "note" || seg.kind === "heading" || seg.kind === "by" || seg.kind === "front";
  if (neutral || speaker.side === "staff" || speaker.side === "none") return { pos: "center", interject: false };
  if (!section || section.mode === "procedural" || !section.lead) return { pos: partyPos(speaker), interject: false };
  const lead = who.get(section.lead)!;
  const leadPos: Pos = variant === "examiner" || lead.side !== "defense" ? "left" : "right";
  if (speaker.key === lead.key) return { pos: leadPos, interject: false };
  if (section.mode === "exam") {
    if (speaker.key === section.witness) return { pos: other(leadPos), interject: false };
    if (speaker.side === "court") return { pos: "center", interject: false };
  } else if (speaker.side === "court") {
    return { pos: other(leadPos), interject: false };
  }
  return { pos: speaker.side === lead.side ? leadPos : other(leadPos), interject: true };
}

/** Puts each turn on the side the chosen Exchange variant gives it. */
export function applyPositions(container: HTMLElement, layout: string) {
  const key = layout === "examiner" ? "posExaminer" : "posLed";
  for (const seg of container.querySelectorAll<HTMLElement>(".seg")) seg.dataset.pos = seg.dataset[key];
}

/** "Mr. Lage (plaintiff) questions Jesús Peña" */
export function zoneLabel(section: PayloadSection, who: Map<string, Speaker>): string | undefined {
  if (section.mode === "procedural" || !section.lead) return undefined;
  const lead = who.get(section.lead)!;
  if (section.mode === "exam") {
    const witness = who.get(section.witness!)!;
    return lead.side === "court" ? `The Court questions ${witness.name}` : `${lead.name} (${SIDE_WORD[lead.side]}) questions ${witness.name}`;
  }
  return `${lead.name} (${SIDE_WORD[lead.side]}) argues to the Court`;
}

function renderSegment(
  seg: PayloadSegment,
  speaker: Speaker,
  cites: Map<string, Citation[]>,
  place: { led: Pos; examiner: Pos; interject: boolean },
): HTMLElement {
  const neutral = seg.kind === "note" || seg.kind === "heading" || seg.kind === "by" || seg.kind === "front";
  const side = neutral ? "none" : speaker.side;
  const box = el("div", `seg k-${seg.kind} side-${side} sp-${speaker.key}`);
  box.id = seg.id;
  box.dataset.posLed = place.led;
  box.dataset.posExaminer = place.examiner;
  box.dataset.pos = place.led;
  if (place.interject) box.classList.add("interject");
  box.dataset.speaker = speaker.key;
  box.dataset.kind = seg.kind;
  if (seg.qa) box.dataset.qa = seg.qa;

  if (!neutral) box.append(badge(speaker));

  const bubble = el("div", "bubble");
  const head = el("div", "who");
  if (seg.kind === "qa") {
    head.append(el("span", "lab", seg.label), " ", el("span", "nm", speaker.name));
  } else if (seg.kind === "speech" || seg.kind === "unknown") {
    head.append(el("span", "nm", speaker.name));
  } else if ((seg.kind === "note" || seg.kind === "front") && seg.label) {
    head.append(el("span", "nm", seg.label));
  }
  if (!neutral && speaker.description) head.append(el("span", "desc", speaker.description));
  if (seg.inferred) {
    const inf = el("span", "inf", " (inferred)");
    inf.title = seg.inferred;
    head.append(inf);
  }
  const sref = el("a", "sref", rangeText(seg));
  sref.href = `#${seg.lines[0]!.id}`;
  sref.setAttribute("aria-label", `Link to ${rangeText(seg)}`);
  head.append(" ", sref);
  if (SPOKEN_KINDS.has(seg.kind) && seg.text) {
    const play = el("button", "play-here", "▶");
    play.type = "button";
    play.dataset.segment = seg.id;
    play.setAttribute("aria-label", `Read aloud from ${seg.start}`);
    play.title = "Read aloud from here";
    head.append(" ", play);
  }

  const say = el("div", "say");
  seg.lines.forEach((line) => {
    if (line.page) say.append(pageMark(line.page));
    say.append(renderLine(line, cites));
  });
  bubble.append(head, say);
  box.append(bubble);
  return box;
}

function renderLegend(people: Speaker[]): HTMLElement {
  const ul = el("ul", "legend");
  ul.setAttribute("aria-label", "Who speaks in this part");
  for (const s of people) {
    const li = el("li");
    const text = el("span");
    text.append(el("span", "nm", s.name), `, ${s.description}`);
    li.append(badge(s, true), text);
    ul.append(li);
  }
  return ul;
}

const SITE_NOTE = "Heading added by this site, not in the transcript";

/**
 * Text written by this site rather than the court reporter: shown in italics
 * with a small muted dagger (tooltip) and, for screen readers, the words
 * "added by this site". The dagger itself is hidden from assistive tech.
 */
function siteText(target: HTMLElement, text: string, note = SITE_NOTE) {
  target.classList.add("site");
  target.title = note;
  const mark = el("span", "site-mark", "†");
  mark.setAttribute("aria-hidden", "true");
  target.append(text, mark, el("span", "sr-only", ` (${note.charAt(0).toLowerCase()}${note.slice(1)})`));
  return target;
}

function renderSection(s: PayloadSection, people: Speaker[] | undefined): HTMLElement[] {
  const h = el(s.level === 1 ? "h2" : "h3", "sec");
  if (s.source === "site") siteText(h, s.title);
  else h.textContent = s.title;
  h.id = s.id;
  return people?.length ? [h, renderLegend(people)] : [h];
}

export function renderToc(sections: PayloadSection[], people: Map<string, Speaker[]>): HTMLElement {
  const ol = el("ol");
  for (const s of sections) {
    const li = el("li");
    const a = el("a");
    if (s.source === "site") siteText(a, s.title);
    else a.textContent = s.title;
    a.href = `#${s.id}`;
    li.append(a, el("span", "at", ` ${s.start}`));
    const who = s.children.length ? undefined : people.get(s.id);
    if (who?.length) {
      const chips = el("span", "chips");
      chips.title = who.map((p) => p.name).join(", ");
      for (const p of who) chips.append(badge(p, true));
      li.append(chips);
    }
    if (s.children.length) li.append(renderToc(s.children, people));
    ol.append(li);
  }
  return ol;
}

/** Speakers in each section, in order of first appearance. */
export function sectionSpeakers(payload: Payload): Map<string, Speaker[]> {
  const who = new Map(payload.speakers.map((s) => [s.key, s]));
  const segs = payload.blocks;
  const index = new Map(segs.map((s, i) => [s.id, i]));
  const flat: PayloadSection[] = [];
  const walk = (list: PayloadSection[]) => list.forEach((s) => (flat.push(s), walk(s.children)));
  walk(payload.sections);
  const out = new Map<string, Speaker[]>();
  flat.forEach((s, i) => {
    const from = index.get(s.segmentId)!;
    // A section runs to the next section at the same or a higher level.
    const next = flat.slice(i + 1).find((n) => n.level <= s.level || (s.level === 1 && n.level === 1));
    const to = next ? index.get(next.segmentId)! : segs.length;
    const keys: string[] = [];
    for (const seg of segs.slice(from, to)) {
      const sp = who.get(seg.speaker)!;
      if (seg.kind === "note" || seg.kind === "heading" || seg.kind === "by" || seg.kind === "front" || sp.side === "none") continue;
      if (!keys.includes(sp.key)) keys.push(sp.key);
    }
    out.set(s.id, keys.map((k) => who.get(k)!));
  });
  return out;
}

export function renderTranscript(payload: Payload, into: HTMLElement, citations: Citation[]): ReaderSegment[] {
  const who = new Map(payload.speakers.map((s) => [s.key, s]));
  const people = sectionSpeakers(payload);
  const cites = new Map<string, Citation[]>();
  for (const c of citations) {
    const ref = `${c.start.page}:${c.start.line}`;
    cites.set(ref, [...(cites.get(ref) ?? []), c]);
  }
  const startsAt = new Map<string, PayloadSection[]>();
  const walk = (list: PayloadSection[]) =>
    list.forEach((s) => {
      startsAt.set(s.segmentId, [...(startsAt.get(s.segmentId) ?? []), s]);
      walk(s.children);
    });
  walk(payload.sections);

  // Each section's turns sit in a zone: the Exchange layout tints it by the
  // side running it and pins a label saying who that is.
  const frag = document.createDocumentFragment();
  let zone: HTMLElement | DocumentFragment = frag;
  let current: PayloadSection | undefined;
  const segments: ReaderSegment[] = [];
  for (const b of payload.blocks) {
    const starting = startsAt.get(b.id) ?? [];
    if (starting.length) {
      current = starting[starting.length - 1]!; // the innermost
      const z = el("section", `zone mode-${current.mode}`);
      if (current.lead) z.classList.add(`lead-${who.get(current.lead)!.side}`);
      z.setAttribute("aria-labelledby", current.id);
      for (const s of starting) {
        // The legend goes under the innermost heading only.
        z.append(...renderSection(s, s.children.length ? undefined : people.get(s.id)));
      }
      const label = zoneLabel(current, who);
      if (label) [...z.querySelectorAll(".sec")].pop()!.after(siteText(el("p", "zone-label"), label, "Label added by this site, not in the transcript"));
      frag.append(z);
      zone = z;
    }
    const speaker = who.get(b.speaker)!;
    const led = exchangePos(b, speaker, current, who, "led");
    const examiner = exchangePos(b, speaker, current, who, "examiner");
    zone.append(renderSegment(b, speaker, cites, { led: led.pos, examiner: examiner.pos, interject: led.interject }));
    segments.push({
      id: b.id,
      index: segments.length,
      kind: b.kind,
      speaker,
      ...(b.qa ? { qa: b.qa } : {}),
      text: b.text,
      start: b.start,
      end: b.end,
    });
  }
  into.replaceChildren(frag);
  return segments;
}
