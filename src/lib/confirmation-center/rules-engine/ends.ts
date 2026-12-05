import type { Prisma } from '@prisma/client';
import type { db } from '../../db';
import type { EngineDocument, EndReason, Rule } from './model';
import { readConfirmationRule } from '../../confirmation-rule-settings';
import { queueOf, runsOf } from './pull';
import type { Facts, QueueFacts } from './registry';
import { endReasonOf, momentOf } from './resolve';
import { readEngineNow } from './storage';
import { lastDayOf } from './analysis/experiment';

type Client = Prisma.TransactionClient | typeof db;

/**
 * WHICH ONE-OFFS HAVE ENDED, now (RE2f) — read only. The same `endReasonOf` the pull reads, fed the real facts: the instant in the store's own timezone, a duration
 * counted from the rule's own start, a count from the engine's own history lines (`runsOf`, the very read the pull makes) and a «until» condition from the queue facts.
 * Nothing about an agent or an order is available here, so a condition on them cannot be judged and never fires — the same as an absent fact anywhere in the engine.
 *
 * Only a one-off that is ON, not locked, and in an engine that is ON is looked at: the rest does nothing now, and an end is announced only for what was running.
 */
export interface DueEnd {
  ruleId: string;
  nameAr: string;
  reason: EndReason;
}

export async function dueOneOffEnds(client: Client, store: { companyId: string; id: string; timezone: string }, now: Date): Promise<{ document: EngineDocument | null; due: DueEnd[] }> {
  const read = await readEngineNow(client, store.companyId, store.id, now.getTime());
  const document = read.unreadable ? null : read.inForce;
  if (!document || !document.enabled) return { document, due: [] };
  const running = document.rules.filter((r) => r.oneOff && r.endedAt === undefined && r.enabled && !r.locked);
  if (running.length === 0) return { document, due: [] };

  const m = momentOf(now, store.timezone);
  const wantsQueue = running.some((r) => r.end?.until !== undefined && /queue\.|\.freshCount|\.newestAgeMinutes/.test(JSON.stringify(r.end.until)));
  const freshAsked = running.some((r) => r.end?.until !== undefined && /\.freshCount|\.newestAgeMinutes/.test(JSON.stringify(r.end.until)));
  const fresh = freshAsked ? (await readConfirmationRule(client, store.companyId, now.getTime())).freshMinutes : undefined;
  const queue: QueueFacts | undefined = wantsQueue ? await queueOf(client, { scope: { companyId: store.companyId, storeId: store.id }, now }, { counts: true, oldest: true, fresh }) : undefined;
  const runs = await runsOf(client, document, { companyId: store.companyId, storeId: store.id, now });
  const facts: Facts = { ...(queue ? { queue } : {}), time: { hour: Math.floor(m.minute / 60), weekday: m.weekday, date: m.date } };

  const due: DueEnd[] = [];
  // The job counts the shared queues store-wide; the win-back and returns counters are per seat (RE5a), so it cannot judge a «لحد ما» that waits on them — the pull still does.
  const unseen = (r: Rule): boolean => /queue\.(count|oldest)\.(WINBACK_NEW|WINBACK_OLD|RETURNS)/.test(JSON.stringify(r.end?.until ?? null));
  for (const rule of running) {
    const reason = endReasonOf(unseen(rule) && rule.end ? { ...rule, end: { ...rule.end, until: undefined } } : rule, runs[rule.id], facts, m);
    if (reason) due.push({ ruleId: rule.id, nameAr: rule.nameAr, reason });
  }
  return { document, due };
}

/**
 * WHICH EXPERIMENTS HAVE ENDED, now (RE5c) — pure on the document: a RUNNING experiment whose last local day is before `today` (the store's own calendar date). The generated dated rules
 * have already stopped by themselves at their day's end; this only says which RECORDS the job should mark ENDED.
 */
export function dueExperimentEnds(document: EngineDocument | null, today: string): { id: string; nameAr: string }[] {
  if (!document) return [];
  return (document.experiments ?? []).filter((e) => e.status === 'RUNNING' && lastDayOf(e) < today).map((e) => ({ id: e.id, nameAr: e.nameAr }));
}
