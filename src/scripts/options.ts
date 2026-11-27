// Reading options, kept per browser in localStorage. Storage can be blocked
// (private windows, previews), so every access is wrapped and the page
// works with the defaults.

export type Layout = "chat" | "script" | "compact";
export type Size = "s" | "m" | "l";

export interface Options {
  layout: Layout;
  colours: boolean;
  badges: boolean;
  size: Size;
  lines: boolean;
  announce: boolean;
  rate: number;
}

export const DEFAULTS: Options = {
  layout: "chat",
  colours: true,
  badges: true,
  size: "m",
  lines: false,
  announce: true,
  rate: 1,
};

const KEY = "doe-v-bonnell:options";
const OLD_LINES_KEY = "doe-v-bonnell:lines";

const LAYOUTS: Layout[] = ["chat", "script", "compact"];
const SIZES: Size[] = ["s", "m", "l"];

export function load(): Options {
  const o = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Options> | null;
    if (saved) {
      if (LAYOUTS.includes(saved.layout as Layout)) o.layout = saved.layout!;
      if (SIZES.includes(saved.size as Size)) o.size = saved.size!;
      for (const k of ["colours", "badges", "lines", "announce"] as const) if (typeof saved[k] === "boolean") o[k] = saved[k];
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
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {
    // not kept
  }
}

/** Puts the options on the transcript container, where the CSS reads them. */
export function apply(o: Options, container: HTMLElement) {
  container.dataset.layout = o.layout;
  container.dataset.size = o.size;
  container.classList.toggle("lines", o.lines);
  container.classList.toggle("no-colour", !o.colours);
  container.classList.toggle("no-badges", !o.badges);
}

/** Wires the options form: fills it from `o`, saves and applies on change. */
export function bind(form: HTMLFormElement, o: Options, onChange: (o: Options) => void) {
  const set = (name: string, value: string) => {
    for (const input of form.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)) {
      if (input.type === "radio") input.checked = input.value === value;
      else if (input.type === "checkbox") input.checked = value === "true";
    }
  };
  set("layout", o.layout);
  set("size", o.size);
  set("colours", String(o.colours));
  set("badges", String(o.badges));
  set("lines", String(o.lines));
  set("announce", String(o.announce));

  form.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    switch (t.name) {
      case "layout":
        o.layout = t.value as Layout;
        break;
      case "size":
        o.size = t.value as Size;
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
}
