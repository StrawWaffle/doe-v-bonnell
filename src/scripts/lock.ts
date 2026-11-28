// Drives the password form (src/components/Lock.astro) for one encrypted file.

import { fetchEnvelope, unlockFromSaved, unlockWithPassword } from "./unlock";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

/**
 * Opens the envelope at `url` with a remembered key, or once the reader types
 * the password; `onOpen` gets the plaintext. `pendingNote`, if given, says
 * where the page will go once open.
 */
export async function openLocked(url: string, onOpen: (plain: ArrayBuffer) => void, pendingNote?: string) {
  const lockBox = $<HTMLElement>("#lock");
  const unavailable = $<HTMLElement>("#unavailable");
  const form = $<HTMLFormElement>("#unlock-form");
  const input = $<HTMLInputElement>("#password");
  const remember = $<HTMLInputElement>("#remember");
  const status = $<HTMLElement>("#unlock-status");
  const pending = $<HTMLElement>("#pending-link");

  const env = await fetchEnvelope(url);
  if (!env) {
    lockBox.hidden = true;
    unavailable.hidden = false;
    return;
  }
  if (pendingNote) {
    pending.textContent = pendingNote;
    pending.hidden = false;
  }
  const done = (plain: ArrayBuffer) => {
    lockBox.hidden = true;
    onOpen(plain);
  };
  const saved = await unlockFromSaved(env);
  if (saved) return done(saved);

  form.hidden = false;
  input.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = form.querySelector("button")!;
    button.disabled = true;
    status.textContent = "Opening…";
    let plain: ArrayBuffer;
    try {
      plain = await unlockWithPassword(input.value, env, remember.checked);
    } catch {
      status.textContent = "That password doesn't open it.";
      input.select();
      button.disabled = false;
      return;
    }
    input.value = "";
    status.textContent = "";
    button.disabled = false;
    done(plain);
  });
}
