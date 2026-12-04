import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { logAudit } from '../../audit';
import { createNotification } from '../../notification';
import { readDoorContext } from '../../confirmation-center/rules-engine/door-context';
import { dueExperimentEnds, dueOneOffEnds } from '../../confirmation-center/rules-engine/ends';
import { END_REASON_AR } from '../../confirmation-center/rules-engine/model';
import { describeChange, endExperiments, endOneOffs } from '../../confirmation-center/rules-engine/storage';
import { momentOf } from '../../confirmation-center/rules-engine/resolve';
import { activeStores } from './shared';

/**
 * «نهاية القواعد العابرة» (RE2f): every five minutes, store by store, a one-off rule of the rules engine that has ended — by its date, its duration, its count or its
 * condition — is MARKED ended in the store's document (`endedAt` + `endReason`, through `endOneOffs`: under the company's row lock, judged by the guard, no version
 * added). The PULL needs none of this to go back to the base — it stops honouring a finished one-off by itself, at the very pull; this job only writes down what already
 * happened, so the library can say «انتهت» and the people who edit the rules are told what ended and why.
 *
 * For each rule it ends: ONE audit line (`RULES_ENGINE_ONEOFF_ENDED`, the rule's own name and the reason in words — no customer field) and ONE in-app notification to
 * the holders of `confirmation.rules_edit` of that store, through the same `createNotification` the other jobs use. Idempotent: a rule already ended is not looked at,
 * so a second tick writes nothing and tells nobody. It never touches an order, and a rule that is not a one-off is never ended.
 */
export const rulesEngineEnds: JobDefinition = {
  name: 'rules-engine-ends',
  everySeconds: 300,
  description: 'نهاية القواعد العابرة: يسجّل اللي خلصت (تاريخ أو مدة أو عدد أو شرط) ويبلّغ المسؤولين، والأساس بيرجع لحاله',
  async run({ now }): Promise<JobResult> {
    let ended = 0;
    for (const store of await activeStores()) {
      const scope = { companyId: store.companyId, storeId: store.id };
      try {
        const { document, due } = await dueOneOffEnds(db, { companyId: store.companyId, id: store.id, timezone: store.country.timezone }, now);
        const dueExperiments = dueExperimentEnds(document, momentOf(now, store.country.timezone).date);
        if (due.length === 0 && dueExperiments.length === 0) continue;
        const context = await readDoorContext({ ...scope, country: store.country, seesNames: false, now });
        if (dueExperiments.length > 0) {
          // «تجربة» (RE5c): the last day has passed — the record is marked ENDED (the dated rules stopped by themselves); the pull never needed this.
          const marked = await endExperiments(db, scope, dueExperiments.map((e) => e.id), { now, context });
          if (marked.refused.length > 0) console.error('rules-engine-ends: the checker refused an experiment END — a bug in the checker', marked.refused.map((c) => c.code));
          for (const one of marked.ended) {
            await logAudit({
              companyId: store.companyId, userId: null, action: 'RULES_ENGINE_EXPERIMENT_ENDED', entity: 'Store', entityId: store.id,
              previousData: { experiment: one.nameAr }, newData: { experiment: one.nameAr, changes: marked.before && marked.after ? describeChange(marked.before, marked.after) : [`انتهت التجربة «${one.nameAr}»`] },
            });
            ended++;
          }
        }
        if (due.length === 0) continue;
        const result = await endOneOffs(db, scope, due, { now, context });
        // The guard may never refuse an end (it returns the base). If it ever does, that is a bug of the checker: say so loudly and leave the rule alone.
        if (result.refused.length > 0) console.error('rules-engine-ends: the checker refused an END — a bug in the checker', result.refused.map((c) => c.code));
        for (const one of result.ended) {
          const sentence = `انتهت القاعدة العابرة «${one.nameAr}»: ${END_REASON_AR[one.reason]}`;
          await logAudit({
            companyId: store.companyId, userId: null, action: 'RULES_ENGINE_ONEOFF_ENDED', entity: 'Store', entityId: store.id,
            previousData: { rule: one.nameAr },
            newData: { rule: one.nameAr, reason: one.reason, reasonAr: END_REASON_AR[one.reason], changes: result.before && result.after ? describeChange(result.before, result.after) : [sentence] },
          });
          await createNotification({
            companyId: store.companyId, storeId: store.id, audience: { permission: 'confirmation.rules_edit' },
            title: 'انتهت قاعدة عابرة', message: `${sentence} — رجع الأساس لحاله`, type: 'SYSTEM_ALERT', link: '/confirmation/rules',
          });
          ended++;
        }
      } catch (error) {
        console.error('rules-engine-ends: a store could not be read', (error as Error)?.name);
      }
    }
    return { processed: ended, detail: ended ? `انتهت ${ended} قاعدة عابرة` : 'ما انتهت قاعدة عابرة' };
  },
};
