import { zonedParts, zonedTimeToInstant } from '../../business-calendar';
import type { CenterPick } from '../../confirmation-queue';
import { agentContextFor } from './agent-context';
import { bucketOfLine, tally } from './counters';
import { readEngineDesk, type EngineDeskAgent } from './desk';
import { readsTeam, selectorsOf } from './peers';
import type { EngineDocument } from './model';
import { BUCKET_KEYS, type BucketKey, type PeerFacts, type QueueFacts, type TeamFacts } from './registry';
import { resolve, type BaseState, type Moment, type RuleRun } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE TEAM, AS A RULE MAY READ IT (MAT-2, M5; no storage, no column — counts from the history lines and the orders the pull already reads).
 *
 *  • `team.doneToday.<bucket>` · `team.inHand` — what ALL the store's girls pulled today and hold now.
 *  • `peer.doneToday.<bucket>` · `peer.inHand` and the event «لما وحدة من الزميلات المحدّدات تخلّص حصتها» — about the colleagues the RULE names (by id or role, chosen by the
 *    owner when he writes it; nobody is named here). Several colleagues are summed; the event fires when ANY of them has spent her limited quotas.
 *
 * COST: read only when a rule reads the team (`readsTeam`), and then a FIXED number of reads whatever the size of the team — one store-wide read of today's lines, one of
 * the orders in hand, one for the colleagues' desk (and one for the members of the named roles). Never one query per girl.
 *
 * A colleague's «finished her quota» is the resolver's own answer for HER (her own layers, her own counts) on the desk's base and the puller's queue, read WITHOUT the
 * team (so a rule about colleagues cannot make a colleague's answer depend on another colleague's — no loop). A quota «in her hand» is not counted for a colleague.
 *
 * NO CUSTOMER: ids, counts and times only; a test reads this file to keep it so.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Tx = Parameters<CenterPick>[0];

const zeros = (): Record<BucketKey, number> => Object.fromEntries(BUCKET_KEYS.map((b) => [b, 0])) as Record<BucketKey, number>;

export { readsTeam, selectorsOf };

export interface TeamAsk {
  companyId: string;
  storeId: string;
  now: Date;
  country: { timezone: string; workHoursStart?: string | null; workHoursEnd?: string | null; weekendDays?: readonly number[] | null };
  document: EngineDocument;
  base: BaseState;
  queue: QueueFacts;
  runs: Readonly<Record<string, RuleRun>>;
  moment: Moment;
}

export async function readTeam(tx: Tx, a: TeamAsk): Promise<TeamFacts> {
  const timezone = a.country.timezone;
  const day = zonedParts(a.now, timezone);
  const dayStart = zonedTimeToInstant(timezone, day.year, day.month, day.day, 0, 0);
  const selectors = selectorsOf(a.document);
  const roleIds = [...new Set(selectors.flatMap((s) => s.roleIds))];
  const members = roleIds.length > 0 ? await tx.confirmationJobRoleMember.findMany({ where: { companyId: a.companyId, jobRoleId: { in: roleIds }, jobRole: { storeId: a.storeId, isActive: true } }, select: { userId: true } }) : [];
  const peerIds = [...new Set([...selectors.flatMap((s) => s.userIds), ...members.map((m) => m.userId)])];
  const [lines, held, desk] = await Promise.all([
    tx.orderClaimHistory.findMany({
      where: { companyId: a.companyId, action: 'CLAIMED', reason: 'PULL_NEXT', createdAt: { gte: dayStart }, order: { storeId: a.storeId } },
      select: { userId: true, createdAt: true, metadata: true },
    }),
    tx.order.findMany({ where: { companyId: a.companyId, storeId: a.storeId, claimedById: { not: null }, confirmationStatus: 'IN_PROGRESS' }, select: { claimedById: true } }),
    peerIds.length > 0
      ? readEngineDesk(tx, { companyId: a.companyId, storeId: a.storeId, userIds: peerIds, now: a.now, country: { timezone, workHoursStart: a.country.workHoursStart ?? '00:00', workHoursEnd: a.country.workHoursEnd ?? '23:59', weekendDays: a.country.weekendDays } })
      : Promise.resolve([] as EngineDeskAgent[]),
  ]);
  const doneToday = zeros();
  const byUser = new Map<string, { createdAt: Date; metadata: string | null }[]>();
  for (const line of lines) {
    const bucket = bucketOfLine(line.metadata);
    if (!bucket) continue;
    doneToday[bucket]++;
    byUser.set(line.userId, [...(byUser.get(line.userId) ?? []), line]);
  }
  const heldBy = new Map<string, number>();
  for (const o of held) if (o.claimedById) heldBy.set(o.claimedById, (heldBy.get(o.claimedById) ?? 0) + 1);

  const peers: Record<string, PeerFacts> = {};
  for (const agent of desk) {
    const tallied = tally(byUser.get(agent.id) ?? [], a.now.getTime(), Math.max(dayStart.getTime(), agent.attendance.firstInAtMs ?? 0));
    const inHand = heldBy.get(agent.id) ?? 0;
    const mine = zeros();
    for (const b of BUCKET_KEYS) mine[b] = tallied.counters[b].doneToday;
    let quotaDone = false;
    if (!agent.disabled && !agent.restToday) {
      const context = agentContextFor(agent, a.moment, { counters: tallied.counters, inHand }, { forcedHoursNow: false });
      const answer = resolve({ document: a.document, base: a.base, queue: a.queue, runs: a.runs }, context, a.moment);
      const limited = Object.values(answer.quotaLeft).filter((v): v is number => v !== null && v !== undefined);
      quotaDone = limited.length > 0 && limited.every((v) => v === 0);
    }
    peers[agent.id] = { roleIds: agent.jobRoleIds, doneToday: mine, inHand, quotaDone };
  }
  return { doneToday, inHand: held.length, peers };
}
