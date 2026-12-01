// Decrypts public/transcript.enc.json, public/source.enc.json and the
// recording (public/audio.enc.json, public/audio/*.bin) in the browser (see
// scripts/build-transcript.mjs and scripts/build-audio.mjs for how they are
// made). All are encrypted under one key, so unlocking one remembers it for all.

export interface Envelope {
  v: 1;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  cipher: "AES-256-GCM";
  compression?: "gzip";
  salt: string;
  iv: string;
  ciphertext: string;
}

// The derived key is remembered in localStorage for 30 days (every tab of
// this browser), tied to the ciphertext's salt: a new ciphertext asks again.
const STORE = "doe-v-bonnell:transcript-key";
const OLD_SESSION_STORE = STORE;
export const REMEMBER_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

interface Saved {
  salt: string;
  key: string;
  expires: number;
}

/** The key that opened the page, kept in memory for the other files under it. */
let current: CryptoKey | undefined;

const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));

export async function fetchEnvelope(url: string): Promise<Envelope | undefined> {
  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) return undefined;
    const env = (await res.json()) as Envelope;
    return env.v === 1 && env.ciphertext ? env : undefined;
  } catch {
    return undefined;
  }
}

async function deriveKey(password: string, env: Envelope): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromB64(env.salt), iterations: env.iterations },
    base,
    { name: "AES-GCM", length: 256 },
    true, // extractable, so the browser can remember it
    ["decrypt"],
  );
}

async function decrypt(key: CryptoKey, env: Envelope): Promise<ArrayBuffer> {
  let plain: ArrayBuffer = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(env.iv) }, key, fromB64(env.ciphertext));
  if (env.compression === "gzip") {
    plain = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  return plain;
}

/** Throws if the password is wrong (AES-GCM authentication fails). */
export async function unlockWithPassword(password: string, env: Envelope, remember: boolean): Promise<ArrayBuffer> {
  const key = await deriveKey(password, env);
  const plain = await decrypt(key, env);
  current = key;
  if (remember) {
    try {
      const raw = await crypto.subtle.exportKey("raw", key);
      const saved: Saved = { salt: env.salt, key: toB64(raw), expires: Date.now() + REMEMBER_DAYS * DAY };
      localStorage.setItem(STORE, JSON.stringify(saved));
    } catch {
      // Storage blocked: the reader still works, it just asks again next time.
    }
  }
  return plain;
}

function readSaved(): Saved | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "null") as Saved | null;
    if (saved && typeof saved.key === "string" && typeof saved.salt === "string" && typeof saved.expires === "number") return saved;
  } catch {
    // unreadable
  }
  return undefined;
}

/** Uses a key remembered earlier, if it hasn't expired and still fits this ciphertext. */
export async function unlockFromSaved(env: Envelope): Promise<ArrayBuffer | undefined> {
  const saved = readSaved();
  if (!saved) return undefined;
  if (saved.expires < Date.now() || saved.salt !== env.salt) {
    forget();
    return undefined;
  }
  try {
    const key = await crypto.subtle.importKey("raw", fromB64(saved.key), "AES-GCM", false, ["decrypt"]);
    const plain = await decrypt(key, env);
    current = key;
    return plain;
  } catch {
    forget();
    return undefined;
  }
}

/** Opens another envelope under the key the page was unlocked with. */
export async function openWithCurrentKey(env: Envelope): Promise<ArrayBuffer> {
  if (!current || !env) throw new Error("locked");
  return decrypt(current, env);
}

/** Opens a binary file under that key: a 12-byte IV, then the ciphertext. */
export async function openBytes(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  if (!current) throw new Error("locked");
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(bytes, 0, 12) }, current, new Uint8Array(bytes, 12));
}

export function forget() {
  current = undefined;
  try {
    localStorage.removeItem(STORE);
  } catch {
    // nothing kept
  }
  try {
    // Earlier versions kept the key per tab.
    sessionStorage.removeItem(OLD_SESSION_STORE);
  } catch {
    // nothing kept
  }
}
