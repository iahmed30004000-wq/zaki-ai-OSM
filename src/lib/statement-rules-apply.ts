import type { Prisma } from '@prisma/client';
import { roundMinor } from './money';
import { readCourierWord } from './couriers/words';
import { decisionMatrix, loadDecisionFacts, returnFeeOf, stateGroup } from './settlement-decisions';
import { RULE_KINDS, RULE_NOTES_AR, feeWithin, hasOldShape, isEmptyRule, tierOf, type StatementRule } from './statement-rules';

type Tx = Prisma.TransactionClient;

/** A row the matcher just wrote MISMATCHED, with an order and nothing else against it (no second line, no other statement, no
 *  open request, no claim on the company, not settled) — the only kind of row a rule may answer. */
export interface RuleCandidate {
  matchId: string;
  orderId: string;
  shippingStatus: string;
  expected: number | null;
  stated: number | null;
  /** The company's status cell of the line, as written. */
  status: string | null;
}

/** A row the matcher just wrote MISSING_IN_SYSTEM, with the number its line carries. */
export interface UnlinkedRow {
  matchId: string;
  number: string | null;
}

export interface RuleOutcome {
  allowed: number;
  returnFees: number;
  parked: number;
  /** Rows left open in the «أقرّ» tier — the matcher's caller tells the owner. */
  awaitingAck: number;
}

const NOTHING: RuleOutcome = { allowed: 0, returnFees: 0, parked: 0, awaitingAck: 0 };

/** What a rule says about one row: an answer it writes, a press it waits for, or nothing. Pure — the tests read it directly. */
/** A DELIVERED line: our order delivered or on the road, and the company's word says delivered (or nothing, on one we hold delivered). */
function onDeliveredLine(c: RuleCandidate): boolean {
  const word = readCourierWord(c.status);
  const group = stateGroup(c.shippingStatus);
  const saysDelivered = word?.outcome === 'DELIVERED' || (word === null && group === 'DELIVERED');
  return (group === 'DELIVERED' || group === 'IN_FLIGHT') && saysDelivered;
}

/** A shortfall on a delivered line above the «أقرّ» tier: «اعتُمد رقم الشركة» takes a written explanation, line by line. */
export function aboveAckTier(rule: StatementRule, c: RuleCandidate, minorUnit: number): boolean {
  if (c.expected === null || c.stated === null || !onDeliveredLine(c)) return false;
  return tierOf(rule, roundMinor(c.expected - c.stated, minorUnit), minorUnit) === 'EXPLAIN';
}

export function ruleSays(rule: StatementRule, c: RuleCandidate, minorUnit: number): 'ALLOW' | 'ACK' | 'RETURN_FEE' | null {
  if (c.expected === null || c.stated === null) return null;
  const word = readCourierWord(c.status);
  if (onDeliveredLine(c)) {
    const tier = tierOf(rule, roundMinor(c.expected - c.stated, minorUnit), minorUnit);
    if (tier === 'ALLOW') return 'ALLOW';
    if (tier === 'ACK') return 'ACK';
    return null;
  }
  // A return fee: «راجع» below zero, our order RETURNED, and no fee of ours on it yet (we expected zero).
  if (c.shippingStatus === 'RETURNED' && word?.outcome === 'RETURNED' && c.expected === 0 && feeWithin(rule, returnFeeOf(c.stated, minorUnit), minorUnit)) {
    return 'RETURN_FEE';
  }
  return null;
}

/** One tier's count and sum, in the statement's currency. */
export interface TierSum {
  count: number;
  sum: number;
}

/** «مجموع كل درجة بيبيّن فوق الكشف وما بيضيع» — what the screen prints above the statement. */
export interface TierTotals {
  /** Answered «ضمن السماح» by the rule. */
  allowed: TierSum;
  /** Answered by the owner's «أقرّ». */
  acknowledged: TierSum;
  /** In the «أقرّ» tier and not answered yet — the rows the press takes. */
  waiting: TierSum & { ids: string[] };
  /** Shortfalls above the «أقرّ» tier on a delivered line: a written explanation each (answered or not). */
  aboveAck: TierSum;
  /** Return fees recorded by the rule. */
  returnFees: TierSum;
  /** Lines with no order parked by the old number's shape. */
  parked: number;
}

interface TierRow {
  id: string;
  result: string;
  orderId: string | null;
  resolution: string | null;
  resolutionKind?: string | null;
  expectedAmount: unknown;
  statementAmount: unknown;
  order: { shippingStatus: string } | null;
  statementLine: { status: string | null } | null;
}

/** The totals of each tier for one statement, read from its rows and the courier's rule; null when neither says anything. */
export function tierTotals(rule: StatementRule, rows: TierRow[], minorUnit: number): TierTotals | null {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const t: TierTotals = {
    allowed: { count: 0, sum: 0 }, acknowledged: { count: 0, sum: 0 }, waiting: { count: 0, sum: 0, ids: [] },
    aboveAck: { count: 0, sum: 0 }, returnFees: { count: 0, sum: 0 }, parked: 0,
  };
  const add = (s: TierSum, v: number) => {
    s.count++;
    s.sum = roundMinor(s.sum + v, minorUnit);
  };
  for (const r of rows) {
    if (r.resolutionKind === RULE_KINDS.PARKED) {
      t.parked++;
      continue;
    }
    if (r.result !== 'MISMATCHED' || !r.orderId || !r.order) continue;
    const expected = num(r.expectedAmount);
    const stated = num(r.statementAmount);
    if (expected === null || stated === null) continue;
    const gap = roundMinor(expected - stated, minorUnit);
    if (r.resolutionKind === RULE_KINDS.ALLOWED) add(t.allowed, gap);
    else if (r.resolutionKind === RULE_KINDS.ACKNOWLEDGED) add(t.acknowledged, gap);
    else if (r.resolutionKind === RULE_KINDS.RETURN_FEE) add(t.returnFees, roundMinor(-stated, minorUnit));
    else if (!isEmptyRule(rule)) {
      const says = ruleSays(rule, {
        matchId: r.id, orderId: r.orderId, shippingStatus: r.order.shippingStatus, expected, stated, status: r.statementLine?.status ?? null,
      }, minorUnit);
      const c = { matchId: r.id, orderId: r.orderId, shippingStatus: r.order.shippingStatus, expected, stated, status: r.statementLine?.status ?? null };
      if (says === 'ACK' && r.resolution === null) {
        add(t.waiting, gap);
        t.waiting.ids.push(r.id);
      } else if (aboveAckTier(rule, c, minorUnit)) {
        add(t.aboveAck, gap);
      }
    }
  }
  const any = t.allowed.count + t.acknowledged.count + t.waiting.count + t.aboveAck.count + t.returnFees.count + t.parked;
  return any > 0 || !isEmptyRule(rule) ? t : null;
}

/**
 * THE RULES ANSWER WHAT THEY MAY — inside the matcher's own transaction, on the rows it just wrote, and only there.
 *
 * Every answer is the answer a person could have given at the single door: the matrix (`decisionMatrix`) is asked for each row
 * with the order as it is now, one order is held by one row, and the write says again that the row is still open and its
 * statement's matching still open. The answer is written with no person (`resolvedById` null), the rule's sentence as its
 * reason, and the rule's qualifier (`resolutionKind`); a re-match keeps it, as it keeps a person's. Nothing here settles,
 * moves money or charges anybody: the approval and the close carry the answers out, as they carry out a person's.
 */
export async function answerByRule(
  tx: Tx,
  p: {
    companyId: string;
    storeId: string;
    statementId: string;
    minorUnit: number;
    rule: StatementRule;
    rows: RuleCandidate[];
    unlinked: UnlinkedRow[];
  }
): Promise<RuleOutcome> {
  if (isEmptyRule(p.rule)) return NOTHING;
  const out: RuleOutcome = { ...NOTHING };
  const at = new Date();

  const said = p.rows.map((c) => ({ c, says: ruleSays(p.rule, c, p.minorUnit) })).filter((x) => x.says !== null);
  out.awaitingAck = said.filter((x) => x.says === 'ACK').length;
  const answering = said.filter((x) => x.says === 'ALLOW' || x.says === 'RETURN_FEE');

  if (answering.length > 0) {
    const facts = await loadDecisionFacts(tx, {
      companyId: p.companyId,
      storeId: p.storeId,
      minorUnit: p.minorUnit,
      rows: answering.map(({ c }) => ({
        id: c.matchId, orderId: c.orderId, expectedAmount: c.expected, statementAmount: c.stated, approvedAt: null, status: c.status,
      })),
    });
    const held = new Set<string>();
    const ids = { ALLOW: [] as string[], RETURN_FEE: [] as string[] };
    for (const { c, says } of answering) {
      if (held.has(c.orderId)) continue;
      const f = facts.get(c.matchId);
      if (!f || !decisionMatrix(f).ACCEPTED_COURIER.allowed || f.claimedElsewhere) continue;
      held.add(c.orderId);
      ids[says === 'RETURN_FEE' ? 'RETURN_FEE' : 'ALLOW'].push(c.matchId);
    }
    // One write per kind: the guards are the same for every row but its id (a statement of a thousand lines short by a little each
    // is exactly what the allowance is for — a thousand writes inside the matcher's transaction would not be).
    for (const kind of ['ALLOW', 'RETURN_FEE'] as const) {
      if (ids[kind].length === 0) continue;
      const fee = kind === 'RETURN_FEE';
      const written = await tx.settlementMatch.updateMany({
        where: {
          id: { in: ids[kind] }, statementId: p.statementId, companyId: p.companyId, result: 'MISMATCHED', resolution: null,
          appliedAt: null, statement: { matchingClosedAt: null },
        },
        data: {
          resolution: 'ACCEPTED_COURIER',
          resolutionNote: fee ? RULE_NOTES_AR.RETURN_FEE : RULE_NOTES_AR.ALLOWED,
          resolvedById: null,
          resolvedAt: at,
          resolutionKind: fee ? RULE_KINDS.RETURN_FEE : RULE_KINDS.ALLOWED,
        },
      });
      if (fee) out.returnFees = written.count;
      else out.allowed = written.count;
    }
  }

  if (p.rule.oldNumber) {
    const parking = p.unlinked.filter((u) => hasOldShape(p.rule.oldNumber, u.number)).map((u) => u.matchId);
    if (parking.length > 0) {
      const parked = await tx.settlementMatch.updateMany({
        where: {
          id: { in: parking }, statementId: p.statementId, companyId: p.companyId, result: 'MISSING_IN_SYSTEM', orderId: null,
          resolution: null, appliedAt: null, statement: { matchingClosedAt: null },
        },
        data: { resolution: 'UNDER_REVIEW', resolutionNote: RULE_NOTES_AR.PARKED, resolvedById: null, resolvedAt: at, resolutionKind: RULE_KINDS.PARKED },
      });
      out.parked = parked.count;
    }
  }
  return out;
}
