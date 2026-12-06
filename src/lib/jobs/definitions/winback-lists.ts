import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { autoMoveIdleLists, expireLists } from '../../winback-private-list';
import { listPolicyFor, policyDue } from '../../confirmation-center/rules-engine/list-policy';
import { bulkAgents } from '../../winback-bulk';
import { winbackPolicy } from '../../winback-policy';
import { winbackTakers } from '../../winback-takers';
import { autoDropForStore } from '../../winback-auto-drop';
import { releaseBacklogForStore } from '../../winback-backlog-release';
import { sharedPoolOn } from '../../winback-shared-pool';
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
 *
 * (4) RE2e — only where the owner switched the automatic backlog release ON (a time and an amount): once a local day, from that time, the old cancellations on «ملغاة سابقاً» are
 * raised oldest-first up to the day's amount (`winback-backlog-release.ts`). OFF by default; the job's name and interval are unchanged.
 */
export const winbackLists: JobDefinition = {
  name: 'winback-lists',
  everySeconds: 900,
  description: 'قوايم الاسترجاع: يرجّع اللي ما انلمس للبنك بعد أيام قاعدة المالك (الافتراضي 3)، وينقل قايمة ما انلمست شفتات قاعدة المالك (الافتراضي شفت كامل) لموظفة شغّالة',
  async run({ now }): Promise<JobResult> {
    let expired = 0;
    let moved = 0;
    let dropped = 0;
    let released = 0;
    const notes: string[] = [];
    for (const store of await activeStores()) {
      const scope = { companyId: store.companyId, storeId: store.id };
      // P3: the days and the shifts are the owner's rule (default = the old 3 days and one shift); the rule's own cadence says how often the check runs.
      const policy = await listPolicyFor(store.companyId, store.id, now, store.country.timezone);
      const due = policyDue(policy, now, 900_000);
      if (due) expired += await expireLists(db, scope, now, policy.expireDays);
      let takers: Awaited<ReturnType<typeof winbackTakers>> | null = null;
      let winbackRules: Awaited<ReturnType<typeof winbackPolicy>> = null;
      try {
        winbackRules = await winbackPolicy(db, store.companyId, store.id, now);
        if (winbackRules) {
          takers = await winbackTakers(scope, store.country);
          dropped += await autoDropForStore(store, winbackRules, takers, now);
        }
      } catch (error) {
        console.error('winback-lists: the new win-back rules could not run for a store', (error as Error)?.name);
      }
      // RE2e: the automatic backlog release (a time and an amount, read on the store's own local clock) — its own switch, OFF by default; a failure here never stops the rest.
      try {
        if (winbackRules) {
          takers ??= await winbackTakers(scope, store.country);
          const out = await releaseBacklogForStore(store, winbackRules, takers, now);
          released += out.released;
          if (out.noteAr) notes.push(out.noteAr);
        }
      } catch (error) {
        console.error('winback-lists: the backlog release could not run for a store', (error as Error)?.name);
      }
      // RE2d: with the shared pool ON, what is still on a private list keeps expiring into the pool above (the old lists drain by themselves), but nobody is moved
      // from one person to another — the pool is the way an untouched row gets to a colleague.
      if (!due || (await sharedPoolOn(store.companyId, store.id))) continue;
      const has = await db.order.count({ where: { ...scope, winbackListUserId: { not: null } } });
      if (has === 0) continue;
      const cal = {
        workHoursStart: store.country.workHoursStart,
        workHoursEnd: store.country.workHoursEnd,
        weekendDays: store.country.weekendDays,
        timezone: store.country.timezone,
      };
      const eligible = (takers ?? (await bulkAgents(scope))).map((a) => a.id);
      moved += await autoMoveIdleLists(db, scope, cal, now, eligible, policy.idleShifts);
    }
    const lists = expired + moved ? `رجع ${expired} — انتقل ${moved}` : null;
    const drop = dropped ? `نزل للاسترجاع ${dropped}` : null;
    const backlog = released ? `نزل من المتراكم ${released}` : null;
    return { processed: expired + moved + dropped + released, detail: [lists, drop, backlog, ...notes].filter(Boolean).join(' — ') || 'ما في شي' };
  },
};
