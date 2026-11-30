import type { CenterDocument } from '@/lib/confirmation-center/store-settings';
import type { CenterSettings } from '@/lib/confirmation-center/settings-model';

/**
 * SINCE WHEN THE STORE HAS BEEN ON ITS MODE — read off the settings document's own versions, no new storage. The versions are newest first; a
 * version «starts» when the next-newer one replaced it. The run of versions on the same mode (and, for MANUAL, the same sub-mode) is walked back
 * to its oldest start. A run that reaches the oldest kept version, or a store nothing was saved for, has no known start: null — the screen says
 * «من قبل ما نسجّل», never a made-up time.
 */
const same = (a: CenterSettings, b: CenterSettings) => a.mode === b.mode && (a.mode !== 'MANUAL' || a.manualSubMode === b.manualSubMode);

export function modeSince(doc: CenterDocument | null, nowMs: number): string | null {
  if (!doc) return null;
  const pending = nowMs < new Date(doc.effectiveAt).getTime();
  const olderStart = (i: number) => doc.previous[i + 1]?.replacedAt ?? null;
  const older = doc.previous.map((p, i) => ({ rule: p.rule, start: olderStart(i) }));
  const chain = pending ? older : [{ rule: doc.current, start: doc.effectiveAt as string | null }, ...older];
  if (chain.length === 0) return null;
  let since = chain[0].start;
  for (let i = 1; i < chain.length; i++) {
    if (!same(chain[i].rule, chain[0].rule)) break;
    since = chain[i].start;
  }
  return since;
}
