"""Redacts the court reporter's PDF the same way the reader withholds text.

    py -P scripts/redact-source.py <source.pdf> <transcript.txt> <redactions.json> <out.pdf>

Run by scripts/build-transcript.mjs, which encrypts the result. Needs PyMuPDF
(pip install pymupdf).

Each span in redactions.json (page:line plus character offsets into the
Workshop's text of that line) is found on its line of the PDF and replaced by a
black box carrying the span's label. The text under a box is removed from the
file, not covered. The word index (pages 102-114) lists every word with where
it occurs, so any index entry for a withheld word is boxed whole: headword,
count and references.

Afterwards the whole file's text is read back, and the script fails if any
withheld word, or any piece of one, is still in it. Nothing withheld is ever
printed: problems name the page:line, never the text.
"""

import json
import re
import sys

import pymupdf

INDEX_FROM = 102  # first page of the word index


def fail(message):
    sys.stderr.write(f"redact-source: {message}\n")
    sys.exit(1)


def norm(word):
    return re.sub(r"[^a-z0-9@._-]", "", word.lower()).strip("._-")


def main():
    if len(sys.argv) != 5:
        fail(__doc__.strip().splitlines()[2].strip())
    pdf_path, txt_path, spans_path, out_path = sys.argv[1:]

    lines = {}
    for raw in open(txt_path, encoding="utf-8").read().splitlines():
        m = re.match(r"^(\d+:\d+) (.*)$", raw)
        if m:
            lines[m[1]] = m[2]
    spans = json.load(open(spans_path, encoding="utf-8"))["spans"]

    doc = pymupdf.open(pdf_path)
    secrets = set()  # every withheld string, for the final check
    boxes = 0

    for span in spans:
        ref = span["ref"]
        line = lines.get(ref)
        if line is None or len(line) != span["lineLength"]:
            fail(f"{ref}: the text doesn't match redactions.json")
        target = line[span["start"]:span["end"]].strip()
        secrets.add(target)
        page_no, line_no = (int(x) for x in ref.split(":"))
        page = doc[page_no - 1]

        # The line's band on the page: between the line number's top and the
        # next line number's top.
        numbers = sorted(
            (w for w in page.get_text("words") if w[0] < 110 and w[4].isdigit() and 1 <= int(w[4]) <= 25),
            key=lambda w: w[1],
        )
        mark = next((w for w in numbers if int(w[4]) == line_no), None)
        if mark is None:
            fail(f"{ref}: line number not found on the PDF page")
        nxt = next((w for w in numbers if int(w[4]) == line_no + 1), None)
        band = pymupdf.Rect(0, mark[1] - 3, page.rect.width, (nxt[1] if nxt else mark[3] + 14) - 1)

        hits = page.search_for(target, clip=band)
        # The same string twice on one line: take the one the offsets point at.
        before = line[: span["start"]].count(target)
        if len(hits) <= before:
            fail(f"{ref}: span not found on its PDF line")
        rect = hits[before]
        label = span["label"]
        # As large as fits the box, up to the body text's size.
        size = min(9.0, rect.height * 0.8, rect.width / (0.52 * len(label)))
        page.add_redact_annot(
            rect,
            text=label if size >= 3.5 else "",
            fontname="helv",
            fontsize=max(size, 3.5),
            fill=(0, 0, 0),
            text_color=(1, 1, 1),
            align=pymupdf.TEXT_ALIGN_CENTER,
        )
        boxes += 1

    # Every word of a withheld string, as it would appear as an index headword.
    tokens = {norm(t) for s in secrets for t in re.split(r"\s+", s)}
    tokens = {t for t in tokens if len(t) >= 2}
    joined = {norm(s.replace(" ", "")) for s in secrets}
    count = re.compile(r"^\[\d+\]$")
    ref_word = re.compile(r"^(-|\d+:\d+,?)$")
    index_entries = 0
    for page in doc.pages(INDEX_FROM - 1, doc.page_count):
        # In the PDF's own order, which runs down each column, so an entry's
        # lines stay together. An entry is a headword (one or more words: a
        # long one wraps), its count "[n]", "-", and its page:line references.
        words = page.get_text("words")
        head = []
        i = 0
        while i < len(words):
            w = words[i]
            if not count.match(w[4]):
                if ref_word.match(w[4]) and not head:
                    i += 1
                    continue
                head.append(w)
                i += 1
                continue
            j = i + 1
            while j < len(words) and ref_word.match(words[j][4]):
                j += 1
            # The headword is the last of the words since the previous entry
            # (a section letter such as "T" can come before it), one word or
            # several when a long one wraps.
            def withheld(name):
                return name in tokens or name in joined or any(t in name for t in joined if len(t) >= 5)

            hit = next((head[n:] for n in range(len(head)) if withheld(norm("".join(h[4] for h in head[n:])))), None)
            if hit:
                for k in [*hit, *words[i:j]]:
                    page.add_redact_annot(pymupdf.Rect(k[:4]), fill=(0, 0, 0))
                index_entries += 1
            head = []
            i = j

    for page in doc:
        page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)

    doc.set_metadata({})
    doc.del_xml_metadata()
    doc.save(out_path, garbage=4, deflate=True, clean=True)
    doc.close()

    # Read the saved file back as a stranger would.
    check = pymupdf.open(out_path)
    text = " ".join(page.get_text() for page in check).lower()
    words = {norm(w) for w in text.split()}
    leaks = 0
    for s in secrets:
        # As a word: a short name can sit inside ordinary words ("covering").
        if re.search(r"(?<![a-z0-9])" + re.escape(s.lower()) + r"(?![a-z0-9])", text):
            leaks += 1
    for t in tokens:
        # Whole words always; pieces of longer words too, except very short ones
        # that occur inside ordinary words.
        if t in words or (len(t) >= 5 and t in text):
            leaks += 1
    meta = {k: v for k, v in (check.metadata or {}).items() if v and k not in ("format", "encryption")}
    if check.embfile_count() or any(list(p.annots()) for p in check):
        leaks += 1
    check.close()
    if leaks:
        fail(f"{leaks} withheld strings are still readable in the redacted PDF")
    if meta:
        fail(f"metadata left in the PDF: {', '.join(meta)}")
    print(f"redact-source: {boxes} spans and {index_entries} index entries boxed; no withheld text left")


main()
