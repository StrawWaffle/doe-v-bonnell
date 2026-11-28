// Reading options, kept per browser in localStorage. Storage can be blocked
// (private windows, previews), so every access is wrapped and the page
// works with the defaults.

/**
 * exchange: sides by role, the leading lawyer on their party's side.
 * examiner ("Examiner left"): sides by role, the leading lawyer always left.
 * chat ("By party"): sides by party.
 */
export type Layout = "exchange" | "examiner" | "chat" | "script" | "compact";
export type Size = "s" | "m" | "l";
/** Background of the section bands in the Exchange layout. */
export type Band = "tint" | "stripes" | "none";

export interface Options {
  layout: Layout;
  /** Set once the reader has picked a layout themselves. */
  layoutChosen: boolean;
  /** Set once the reader has picked a section background themselves. */
  bandChosen: boolean;
  colours: boolean;
  badges: boolean;
  size: Size;
  band: Band;
  lines: boolean;
  announce: boolean;
  rate: number;
}

export const DEFAULTS: Options = {
  layout: "exchange",
  layoutChosen: false,
  bandChosen: false,
  colours: true,
  badges: true,
  size: "m",
  band: "stripes",
  lines: false,
  announce: false,
  rate: 1,
};

const KEY = "doe-v-bonnell:options";
const OLD_LINES_KEY = "doe-v-bonnell:lines";

const LAYOUTS: Layout[] = ["exchange", "examiner", "chat", "script", "compact"];
/** Version of the saved format; older saves are read as described in load(). */
const VERSION = 4;
const SIZES: Size[] = ["s", "m", "l"];
const BANDS: Band[] = ["tint", "stripes", "none"];

export function load(): Options {
  const o = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Partial<Options> & { v?: number }) | null;
    if (saved) {
      // Only the reader's own picks are kept; everything else follows the
      // current defaults. Older saves:
      // - before layoutChosen, every save stored a layout: "chat" there was
      //   the default, script or compact a pick;
      // - before version 3, "exchange" meant today's "examiner" variant, so a
      //   pick of it stays that variant;
      // - before bandChosen, "tint" was the default, stripes or none a pick;
      // - before version 4, announcing speakers was on by default and every
      //   save stored it, so only a later save's choice counts.
      let layout = saved.layout as Layout | undefined;
      const layoutChosen = saved.layoutChosen === true || (saved.layoutChosen === undefined && (layout === "script" || layout === "compact"));
      if ((saved.v ?? 0) < 3 && layout === "exchange" && layoutChosen) layout = "examiner";
      if (layoutChosen && layout && LAYOUTS.includes(layout)) {
        o.layout = layout;
        o.layoutChosen = true;
      }
      const bandChosen = saved.bandChosen === true || (saved.bandChosen === undefined && (saved.band === "stripes" || saved.band === "none"));
      if (bandChosen && BANDS.includes(saved.band as Band)) {
        o.band = saved.band!;
        o.bandChosen = true;
      }
      if (SIZES.includes(saved.size as Size)) o.size = saved.size!;
      for (const k of ["colours", "badges", "lines"] as const) if (typeof saved[k] === "boolean") o[k] = saved[k];
      if ((saved.v ?? 0) >= 4 && typeof saved.announce === "boolean") o.announce = saved.announce;
      if (typeof saved.rate === "number" && saved.rate >= 0.5 && saved.rate <= 2) o.rate = saved.rate;
    } else if (localStorage.getItem(OLD_LINES_KEY) === "1") {
      o.lines = true;
    }
  } catch {
    // defaults
  }
  return o;
}

export function save(o: Options) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...o, v: VERSION }));
  } catch {
    // not kept
  }
}

/** Puts the options on the transcript container, where the CSS reads them. */
export function apply(o: Options, container: HTMLElement) {
  container.dataset.layout = o.layout;
  container.dataset.size = o.size;
  container.dataset.band = o.band;
  container.classList.toggle("lines", o.lines);
  container.classList.toggle("no-colour", !o.colours);
  container.classList.toggle("no-badges", !o.badges);
}

/** Sets the layout as the reader's own choice, saves and applies it. */
export function chooseLayout(o: Options, layout: Layout) {
  o.layout = layout;
  o.layoutChosen = true;
  save(o);
}

/** Wires the options form: fills it from `o`, saves and applies on change. Returns a refresh function. */
export function bind(form: HTMLFormElement, o: Options, onChange: (o: Options) => void): () => void {
  const set = (name: string, value: string) => {
    for (const input of form.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)) {
      if (input.type === "radio") input.checked = input.value === value;
      else if (input.type === "checkbox") input.checked = value === "true";
    }
  };
  const fill = () => {
    set("layout", o.layout);
    set("size", o.size);
    set("band", o.band);
    set("colours", String(o.colours));
    set("badges", String(o.badges));
    set("lines", String(o.lines));
    set("announce", String(o.announce));
  };
  fill();

  form.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    switch (t.name) {
      case "layout":
        o.layout = t.value as Layout;
        o.layoutChosen = true;
        break;
      case "size":
        o.size = t.value as Size;
        break;
      case "band":
        o.band = t.value as Band;
        o.bandChosen = true;
        break;
      case "colours":
      case "badges":
      case "lines":
      case "announce":
        o[t.name] = t.checked;
        break;
      default:
        return;
    }
    save(o);
    onChange(o);
  });
  form.addEventListener("submit", (e) => e.preventDefault());
  return fill;
}
