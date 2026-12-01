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
/** Read aloud with the recording made for this site, or the browser's own voices. */
export type VoiceChoice = "recorded" | "browser";

export interface Options {
  layout: Layout;
  colours: boolean;
  badges: boolean;
  size: Size;
  band: Band;
  lines: boolean;
  announce: boolean;
  rate: number;
  voice: VoiceChoice;
}

export const DEFAULTS: Options = {
  layout: "exchange",
  colours: true,
  badges: true,
  size: "m",
  band: "stripes",
  lines: false,
  announce: false,
  rate: 1,
  voice: "recorded",
};

/**
 * Only what the reader has changed is stored; everything else follows
 * DEFAULTS, so a default can change later and reach everyone who never
 * touched that option.
 */
const KEY = "doe-v-bonnell:choices";
/** Earlier formats, which stored every option; cleared on load. */
const OLD_KEYS = ["doe-v-bonnell:options", "doe-v-bonnell:lines"];

const VALID: { [K in keyof Options]: (v: unknown) => boolean } = {
  layout: (v) => ["exchange", "examiner", "chat", "script", "compact"].includes(v as string),
  size: (v) => ["s", "m", "l"].includes(v as string),
  band: (v) => ["tint", "stripes", "none"].includes(v as string),
  colours: (v) => typeof v === "boolean",
  badges: (v) => typeof v === "boolean",
  lines: (v) => typeof v === "boolean",
  announce: (v) => typeof v === "boolean",
  rate: (v) => typeof v === "number" && v >= 0.5 && v <= 2,
  voice: (v) => ["recorded", "browser"].includes(v as string),
};

let chosen: Partial<Options> = {};

export function load(): Options {
  chosen = {};
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (saved && typeof saved === "object") {
      for (const k of Object.keys(VALID) as (keyof Options)[]) {
        if (k in saved && VALID[k](saved[k])) (chosen as Record<string, unknown>)[k] = saved[k];
      }
    }
  } catch {
    // defaults
  }
  return { ...DEFAULTS, ...chosen };
}

/** Sets an option as the reader's own choice and stores it. */
export function choose<K extends keyof Options>(o: Options, key: K, value: Options[K]) {
  o[key] = value;
  chosen[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(chosen));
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
    set("voice", o.voice);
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
        choose(o, "layout", t.value as Layout);
        break;
      case "size":
        choose(o, "size", t.value as Size);
        break;
      case "band":
        choose(o, "band", t.value as Band);
        break;
      case "voice":
        choose(o, "voice", t.value as VoiceChoice);
        break;
      case "colours":
      case "badges":
      case "lines":
      case "announce":
        choose(o, t.name, t.checked);
        break;
      default:
        return;
    }
    onChange(o);
  });
  form.addEventListener("submit", (e) => e.preventDefault());
  return fill;
}
