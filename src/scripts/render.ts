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

function pageMark(page: number) {
  const m = el("span", "pb", `p. ${page}`);
  m.id = `p${page}`;
  return m;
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

function renderSegment(seg: PayloadSegment, speaker: Speaker, cites: Map<string, Citation[]>): HTMLElement {
  const neutral = seg.kind === "note" || seg.kind === "heading" || seg.kind === "by" || seg.kind === "front";
  const side = neutral ? "none" : speaker.side;
  const box = el("div", `seg k-${seg.kind} side-${side} sp-${speaker.key}`);
  box.id = seg.id;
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

function renderSection(s: PayloadSection, people: Speaker[] | undefined): HTMLElement[] {
  const h = el(s.level === 1 ? "h2" : "h3", "sec", s.title);
  h.id = s.id;
  return people?.length ? [h, renderLegend(people)] : [h];
}

export function renderToc(sections: PayloadSection[], people: Map<string, Speaker[]>): HTMLElement {
  const ol = el("ol");
  for (const s of sections) {
    const li = el("li");
    const a = el("a", undefined, s.title);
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

  const frag = document.createDocumentFragment();
  const segments: ReaderSegment[] = [];
  for (const b of payload.blocks) {
    for (const s of startsAt.get(b.id) ?? []) {
      // The legend goes under the innermost heading only.
      frag.append(...renderSection(s, s.children.length ? undefined : people.get(s.id)));
    }
    const speaker = who.get(b.speaker)!;
    frag.append(renderSegment(b, speaker, cites));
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
