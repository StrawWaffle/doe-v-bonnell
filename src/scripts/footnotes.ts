// Footnote markers on lines the hashing review cites. One popover, moved next
// to whichever marker opened it, so it follows the marker in tab order and
// never traps focus. Opens on hover, keyboard focus or tap; Esc closes it.

import type { Citation } from "../lib/citations";

export function setupFootnotes(root: HTMLElement, citations: Citation[], reviewUrl: string) {
  const byId = new Map(citations.map((c) => [c.id, c]));
  const pop = document.createElement("div");
  pop.className = "fn-pop";
  pop.id = "fn-pop";
  pop.setAttribute("role", "group");
  pop.setAttribute("aria-label", "From the hashing review");
  pop.hidden = true;

  let owner: HTMLButtonElement | undefined;
  let pinned = false;
  let hideTimer: number | undefined;

  const fill = (button: HTMLButtonElement) => {
    pop.replaceChildren();
    for (const id of (button.dataset.cites ?? "").split(" ")) {
      const c = byId.get(id);
      if (!c) continue;
      const item = document.createElement("div");
      item.className = "fn-item";
      const sec = document.createElement("p");
      sec.className = "fn-sec";
      sec.textContent = `Hashing review, ${c.section}`;
      const quote = document.createElement("p");
      quote.className = "fn-text";
      quote.textContent = c.excerpt;
      const link = document.createElement("a");
      link.href = `${reviewUrl}#${c.id}`;
      link.textContent = `Read it in the review (cites ${c.ref})`;
      item.append(sec, quote, link);
      pop.append(item);
    }
  };

  const place = (button: HTMLButtonElement) => {
    // The popover sits in the line's .say block, right after the line.
    const say = button.closest<HTMLElement>(".say")!;
    const line = button.closest<HTMLElement>(".ln")!;
    line.after(pop);
    const s = say.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const width = Math.min(360, s.width);
    pop.style.width = `${width}px`;
    pop.style.left = `${Math.max(0, Math.min(b.left - s.left - 12, s.width - width))}px`;
    pop.style.top = `${b.bottom - s.top + 6}px`;
  };

  const open = (button: HTMLButtonElement, pin = false) => {
    window.clearTimeout(hideTimer);
    if (owner && owner !== button) close(false);
    owner = button;
    pinned = pinned || pin;
    fill(button);
    pop.hidden = false;
    place(button);
    button.setAttribute("aria-expanded", "true");
    button.setAttribute("aria-controls", pop.id);
  };

  const close = (refocus: boolean) => {
    window.clearTimeout(hideTimer);
    if (!owner) return;
    const b = owner;
    owner = undefined;
    pinned = false;
    pop.hidden = true;
    b.setAttribute("aria-expanded", "false");
    if (refocus) b.focus();
  };

  const closeSoon = () => {
    if (pinned) return;
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (!pinned && !pop.matches(":hover") && !pop.contains(document.activeElement) && owner !== document.activeElement) close(false);
    }, 250);
  };

  const fnFrom = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLButtonElement>("button.fn") : null);

  root.addEventListener("mouseover", (e) => {
    const b = fnFrom(e.target);
    if (b && !pinned) open(b);
  });
  root.addEventListener("mouseout", (e) => {
    if (fnFrom(e.target) || (e.target instanceof Node && pop.contains(e.target))) closeSoon();
  });
  root.addEventListener("focusin", (e) => {
    const b = fnFrom(e.target);
    if (b) open(b);
  });
  root.addEventListener("focusout", (e) => {
    const next = e.relatedTarget as Node | null;
    if (owner && next && (pop.contains(next) || next === owner)) return;
    if (fnFrom(e.target) || (e.target instanceof Node && pop.contains(e.target))) {
      if (!pinned || !next) closeSoon();
      else close(false);
    }
  });
  root.addEventListener("click", (e) => {
    const b = fnFrom(e.target);
    if (!b) return;
    e.preventDefault();
    if (owner === b && pinned) close(false);
    else open(b, true);
  });
  document.addEventListener("click", (e) => {
    if (!owner || !(e.target instanceof Node)) return;
    if (pop.contains(e.target) || owner.contains(e.target)) return;
    close(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && owner) {
      e.preventDefault();
      close(true);
    }
  });
  window.addEventListener("resize", () => owner && place(owner));
}
