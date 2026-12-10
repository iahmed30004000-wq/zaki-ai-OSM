/**
 * A BACKGROUND READ REFRESHES WHAT IS SHOWN, NEVER WHAT IS BEING EDITED (audit F-09 · A-112).
 *
 * A settings screen that reads again when the person comes back to the tab (`useLiveRefresh`) used to replace every box with what the server held,
 * so a prompt typed and not yet saved was gone with no message. The rule here, key by key: a key the person has NOT touched (what is shown equals what the
 * server gave the last time) takes the server's new value; a key she HAS touched keeps what she typed. A key the server dropped goes too when she has not touched it; one she typed in stays.
 *
 * Pure, so the screen's test and this file's own test can read it without a browser.
 */
const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** `typed`: what is on screen · `was`: what the server gave the last time · `now`: what it gives now. */
export function keepTyped<T extends object>(typed: T, was: T | null | undefined, now: T): T {
  const t = typed as Record<string, unknown>;
  const w = (was ?? null) as Record<string, unknown> | null;
  const n = now as Record<string, unknown>;
  const out: Record<string, unknown> = { ...t };
  for (const key of Object.keys(n)) {
    if (same(t[key], w?.[key])) out[key] = n[key]; // untouched: the server's word
  }
  // A key the server no longer holds (somebody reset it) goes too — unless she typed in it: saving must not bring back what a colleague removed.
  for (const key of Object.keys(t)) {
    if (!(key in n) && w && key in w && same(t[key], w[key])) delete out[key];
  }
  return out as T;
}

/** The same rule for one box. */
export const keepTypedText = (typed: string, was: string | null | undefined, now: string): string => (typed === (was ?? '') ? now : typed);
