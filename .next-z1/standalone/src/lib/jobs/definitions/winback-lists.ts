import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { autoMoveIdleLists, expireLists } from '../../winback-private-list';
import { bulkAgents } from '../../winback-bulk';
import { winbackPolicy } from '../../winback-policy';
import { winbackTakers } from '../../winback-takers';
import { autoDropForStore } from '../../winback-auto-drop';
import { activeStores } from './shared';

/**
 * «قوايم الاسترجاع» (F12, the owner's ruling 25/11): for each store, (1) what a private win-back list held untouched for three days goes
 * back to the win-back pool, marked «انعرض من قبل»; (2) a list nobody touched for one full shift moves its untouched rows to the active
 * agent with the fewest open rows. Store by store, idempotent (a second pass finds nothing to do), and it reads only orders carrying a
 * list mark — no other order is touched (the 165 handed out by hand on 25/11 carry none).
 *
 * (3) Only for a store acting under its NEW win-back rules (the confirmation centre, 2.7): the cancelled orders that just reached «after
 * N days» are raised and dealt evenly to whoever takes win-back (`winback-auto-drop.ts`) — and (2) then moves only among them. A store
 * with no new rules is (1) and (2), as it was. A failure of (3) never stops (1) or (2).
 */
export const winbackLists: JobDefinition = {
  name: 'winback-lists',
  everySeconds: 900,
  description: 'قوايم الاسترجاع: يرجّع اللي ما انلمس بعد 3 أيام، وينقل قايمة ما انلمست شفت كامل لموظفة شغّالة',
  async run({ now }): Promise<JobResult> {
    let expired = 0;
    let moved = 0;
    let dropped = 0;
    for (const store of await activeStores()) {
      const scope = { companyId: store.companyId, storeId: store.id };
      expired += await expireLists(db, scope, now);
      let takers: Awaited<ReturnType<typeof winbackTakers>> | null = null;
      try {
        const policy = await winbackPolicy(db, store.companyId, store.id, now);
        if (policy) {
          takers = await winbackTakers(scope, store.country);
          dropped += await autoDropForStore(store, policy, takers, now);
        }
      } catch (error) {
        console.error('winback-lists: the new win-back rules could not run for a store', (error as Error)?.name);
      }
      const has = await db.order.count({ where: { ...scope, winbackListUserId: { not: null } } });
      if (has === 0) continue;
      const cal = {
        workHoursStart: store.country.workHoursStart,
        workHoursEnd: store.country.workHoursEnd,
        weekendDays: store.country.weekendDays,
        timezone: store.country.timezone,
      };
      const eligible = (takers ?? (await bulkAgents(scope))).map((a) => a.id);
      moved += await autoMoveIdleLists(db, scope, cal, now, eligible);
    }
    const lists = expired + moved ? `رجع ${expired} — انتقل ${moved}` : null;
    const drop = dropped ? `نزل للاسترجاع ${dropped}` : null;
    return { processed: expired + moved + dropped, detail: [lists, drop].filter(Boolean).join(' — ') || 'ما في شي' };
  },
};
