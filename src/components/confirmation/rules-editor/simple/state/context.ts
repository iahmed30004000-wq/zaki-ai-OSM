import type { GuardContext } from '@/lib/confirmation-center/rules-engine/guard';
import { BUCKETS } from '@/lib/confirmation-center/rules-engine/registry';

/**
 * THE DRAFT'S OWN JUDGE, ON THE BROWSER'S SIDE (RE3c1). The browser does not hold the store's desk (its people, hours and rest days), so the guard it runs in the draft's history has an EMPTY desk
 * and a base that pulls every bucket (so no bucket is «unpulled» and no restriction is a gap that the real base would not make): it still refuses everything that needs no desk (a switch that contradicts itself, a source ranked twice, overlapping one-offs, a coverage gap…), and it can never refuse
 * what the real desk would allow — a person it does not know is simply not judged. The desk-dependent conflicts (a window on her rest day, outside her shift, a suspended account) come from the SERVER
 * judging the whole draft on every change (`check`), and «احفظ» stays shut while it names an error. The server judges once more at the save.
 */
export const clientContext = (instant: Date): GuardContext => ({
  desk: { timezone: 'UTC', agents: [] },
  base: { buckets: BUCKETS.map((b) => b.key), filters: {}, caps: {}, stack: {} },
  instant,
});
