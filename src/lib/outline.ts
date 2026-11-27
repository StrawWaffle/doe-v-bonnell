// Hand-kept facts about the October 2, 2026 transcript that the parser can't
// work out from the text alone. Every ref is "page:line".

import type { SectionMode } from "./transcript.ts";

export type Override =
  | { as: "Q" | "A"; why: string }
  | { as: "note"; label?: string; why: string };

/** Lines that start a new segment although they carry no speaker marker. */
export const overrides: Record<string, Override> = {
  "101:5": { as: "note", label: "Reporter's certificate", why: "The court reporter's certificate follows the end of the hearing." },
};

/** Front matter: each of these pages is one segment, with this label. */
export const frontMatter: Record<number, string> = {
  1: "Caption and appearances",
  2: "Court reporter",
  3: "Index",
};

export interface OutlineEntry {
  ref: string;
  title: string;
  level: 1 | 2;
  /** Set for examinations: the parser checks that the ref is that heading. */
  exam?: "DIRECT" | "CROSS" | "REDIRECT";
  /**
   * Who runs the section, for the Exchange layout. exam: lead examines,
   * witness answers. argument: lead argues, the Court answers. procedural:
   * speakers sit by party.
   */
  mode: SectionMode;
  lead?: string;
  witness?: string;
}

/** Table of contents. Each ref must be the first line of a segment. */
export const outline: OutlineEntry[] = [
  { ref: "1:1", title: "Caption, appearances and index", level: 1, mode: "procedural" },
  { ref: "4:1", title: "Call to order and appearances", level: 1, mode: "procedural" },
  { ref: "4:21", title: "Testimony of Steven Bonnell", level: 1, mode: "procedural" },
  { ref: "5:10", title: "Direct examination by Mr. Lage", level: 2, exam: "DIRECT", mode: "exam", lead: "lage", witness: "bonnell" },
  { ref: "40:12", title: "Cross-examination by Mr. Brettler", level: 2, exam: "CROSS", mode: "exam", lead: "brettler", witness: "bonnell" },
  { ref: "49:21", title: "Redirect examination by Mr. Lage", level: 2, exam: "REDIRECT", mode: "exam", lead: "lage", witness: "bonnell" },
  { ref: "55:18", title: "Questions from the Court", level: 2, mode: "exam", lead: "court", witness: "bonnell" },
  { ref: "57:23", title: "Testimony of Jesús Peña", level: 1, mode: "procedural" },
  { ref: "58:16", title: "Direct examination by Mr. Lage", level: 2, exam: "DIRECT", mode: "exam", lead: "lage", witness: "pena" },
  { ref: "59:18", title: "Qualifications", level: 2, mode: "exam", lead: "lage", witness: "pena" },
  { ref: "60:18", title: "Direct examination, continued", level: 2, mode: "exam", lead: "lage", witness: "pena" },
  { ref: "76:14", title: "Motion to strike", level: 2, mode: "argument", lead: "brettler" },
  { ref: "76:23", title: "Cross-examination by Mr. Brettler", level: 2, exam: "CROSS", mode: "exam", lead: "brettler", witness: "pena" },
  { ref: "77:22", title: "Close of evidence and recess", level: 1, mode: "procedural" },
  { ref: "78:24", title: "Argument", level: 1, mode: "argument", lead: "lage" },
  { ref: "79:11", title: "Plaintiff: Mr. Lage", level: 2, mode: "argument", lead: "lage" },
  { ref: "80:15", title: "The Court's concerns", level: 2, mode: "argument", lead: "lage" },
  { ref: "89:3", title: "Defense: Mr. Brettler", level: 2, mode: "argument", lead: "brettler" },
  { ref: "98:2", title: "Plaintiff's reply", level: 2, mode: "argument", lead: "lage" },
  { ref: "98:18", title: "The Court's closing remarks", level: 2, mode: "argument", lead: "lage" },
  { ref: "100:17", title: "Defendant's Exhibit 1 admitted", level: 2, mode: "procedural" },
  { ref: "101:5", title: "Reporter's certificate", level: 1, mode: "procedural" },
];
