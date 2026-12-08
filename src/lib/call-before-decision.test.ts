import { describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «لازم مكالمة مسجّلة قبل التأكيد أو الرفض» — THE GUARD (the owner's call-logging decision, 2026-12-08, C1 + C3).
 *
 * DEFINITION OF DONE for this file:
 *   · a human with NO contact of hers on the order since her claim ⇒ BLOCKED (confirm, and a reject that needs a word with the customer);
 *   · a human with a call · a WhatsApp attempt · «الزبون ع الخط» ⇒ LOGGED;
 *   · POSITIVE (coordinator, 8/12, live data): her own «اتصال» press (PHONE · OPENED) since the claim counts — a colleague's press and one from before her claim do not;
 *   · NEGATIVE: an SMS · the decision's own line (`PHONE · CONFIRMED`) · a line from before her claim ⇒ do not count;
 *   · a bot (`{ automation: true }`) ⇒ never asked; a holder of `orders.decide_without_call` ⇒ never asked;
 *   · the store's switch OFF ⇒ not asked; ON by default and when the switch cannot be read;
 *   · a reject for a duplicate / wrong number / outside the area needs no call;
 *   · the list's answer (`callLoggedOf`) and the door's answer agree (one definition, `call-gate-rules.ts`).
 * ═══════════════════════════════════════════════════════════════════════
 */

const { can } = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock('./authorization', () => ({ can: (...a: unknown[]) => can(...a) }));

import { assertCallLoggedBeforeDecision, callGateVerdict, callLoggedOf, DECIDE_WITHOUT_CALL } from './call-before-decision';
import { CALL_REQUIRED_CODE, CALL_REQUIRED_MESSAGE } from './call-gate-words';
import { COUNTING_LINE_WHERE, lineCountsForTheGate, loggedSinceClaim } from './call-gate-rules';
import { forgetCallGate } from './call-before-decision-switch';
import { CONTACT_RESULTS, CUSTOMER_CALLBACK_RESULT } from './confirmation-workflow';
import type { SessionUser } from '@/types/auth';

const ME = { id: 'agent-1', role: 'CONFIRMATION_AGENT', status: 'ACTIVE' } as unknown as SessionUser;
const CLAIMED = new Date('2026-12-08T09:00:00Z');
const AFTER = new Date('2026-12-08T09:05:00Z');
const BEFORE = new Date('2026-12-08T08:00:00Z');

type Line = { employeeId?: string; contactMethod: string; result: string; createdAt: Date };

/** A fake client that answers the way the database would for the guard's own filter: the lines it was given, kept by the same pure rule. */
function client(lines: Line[], settings: Record<string, unknown> | 'broken' | null = null) {
  const findMany = vi.fn(async (q: { where: { employeeId?: string; orderId?: unknown; AND?: unknown[] } }) => lines.filter((l) => (l.employeeId === undefined || l.employeeId === q.where.employeeId) && lineCountsForTheGate(l)));
  const findUnique = vi.fn(async () => {
    if (settings === 'broken') throw new Error('db down');
    return { settings: JSON.stringify(settings ?? {}) };
  });
  return { c: { orderContactAttempt: { findMany }, company: { findUnique } } as never, findMany, findUnique };
}

const ask = (over: Record<string, unknown> = {}) => ({
  decider: ME,
  companyId: `c-${Math.random()}`,
  storeId: 's1',
  order: { id: 'o1', claimedAt: CLAIMED },
  decision: 'CONFIRM' as const,
  ...over,
});

describe('the gate — a human', () => {
  it('with no contact of hers since the claim is BLOCKED, and the refusal carries the sentence, the code and the log buttons', async () => {
    can.mockReturnValue(false);
    const { c } = client([]);
    const refusal = await assertCallLoggedBeforeDecision(c, ask());
    expect(refusal?.status).toBe(409);
    expect(refusal?.body.code).toBe(CALL_REQUIRED_CODE);
    expect(refusal?.body.errorAr).toBe(CALL_REQUIRED_MESSAGE);
    expect(refusal?.body.logActions).toEqual(['ANSWERED', 'NO_ANSWER', 'WHATSAPP']);
  });

  it.each([
    ['a call that was answered', { contactMethod: 'PHONE', result: 'ANSWERED' }],
    ['a call nobody answered', { contactMethod: 'PHONE', result: 'NO_ANSWER' }],
    ['a WhatsApp attempt («تواصلت عالواتساب»)', { contactMethod: 'WHATSAPP', result: 'MESSAGE_SENT' }],
    ['the customer on the line («الزبون ع الخط»)', { contactMethod: 'PHONE', result: CUSTOMER_CALLBACK_RESULT }],
    ['her press on «اتصال» (OPENED by her since the claim)', { contactMethod: 'PHONE', result: 'OPENED' }],
  ])('with %s since the claim PASSES', async (_name, line) => {
    can.mockReturnValue(false);
    const { c } = client([{ ...line, createdAt: AFTER }]);
    expect(await callGateVerdict(c, ask())).toBe('LOGGED');
    expect(await assertCallLoggedBeforeDecision(c, ask())).toBeNull();
  });

  it.each([
    ['an SMS', { contactMethod: 'SMS', result: 'MESSAGE_SENT' }],
    ["the decision's own line (what the order window writes just before the yes)", { contactMethod: 'PHONE', result: 'CONFIRMED' }],
    ["the decision's own line of a no", { contactMethod: 'PHONE', result: 'REJECTED' }],
  ])('%s does NOT count', async (_name, line) => {
    can.mockReturnValue(false);
    const { c } = client([{ ...line, createdAt: AFTER }]);
    expect(await callGateVerdict(c, ask())).toBe('BLOCKED');
  });

  it('a line from before her claim does not count (a new claim starts again)', () => {
    expect(loggedSinceClaim([{ employeeId: ME.id, contactMethod: 'PHONE', result: 'ANSWERED', createdAt: BEFORE }], ME.id, CLAIMED)).toBe(false);
    expect(loggedSinceClaim([{ employeeId: ME.id, contactMethod: 'PHONE', result: 'ANSWERED', createdAt: AFTER }], ME.id, CLAIMED)).toBe(true);
    // The two clocks of the new-order form: a line a hair before the claim's own stamp is still this claim's.
    expect(loggedSinceClaim([{ employeeId: ME.id, contactMethod: 'PHONE', result: 'ANSWERED', createdAt: new Date(CLAIMED.getTime() - 1000) }], ME.id, CLAIMED)).toBe(true);
  });

  it('OPENED by her since the claim passes; OPENED by a colleague does not; OPENED before her claim does not', () => {
    const open = (employeeId: string, createdAt: Date) => [{ employeeId, contactMethod: 'PHONE', result: 'OPENED', createdAt }];
    expect(loggedSinceClaim(open(ME.id, AFTER), ME.id, CLAIMED)).toBe(true);
    expect(loggedSinceClaim(open('someone-else', AFTER), ME.id, CLAIMED)).toBe(false);
    expect(loggedSinceClaim(open(ME.id, BEFORE), ME.id, CLAIMED)).toBe(false);
  });

  it("a colleague's line is not hers", () => {
    expect(loggedSinceClaim([{ employeeId: 'someone-else', contactMethod: 'PHONE', result: 'ANSWERED', createdAt: AFTER }], ME.id, CLAIMED)).toBe(false);
  });

  it('a reject that needs a word with the customer is blocked; one that needs none (a duplicate) is not', async () => {
    can.mockReturnValue(false);
    const { c } = client([]);
    expect(await callGateVerdict(c, ask({ decision: 'REJECT', rejectionReason: 'CUSTOMER_CHANGED_MIND' }))).toBe('BLOCKED');
    expect(await callGateVerdict(c, ask({ decision: 'REJECT', rejectionReason: 'DUPLICATE_ORDER' }))).toBe('NO_CALL_NEEDED');
    expect(await callGateVerdict(c, ask({ decision: 'REJECT', rejectionReason: 'WRONG_NUMBER' }))).toBe('NO_CALL_NEEDED');
  });
});

describe('who is not asked', () => {
  it('a bot (the automation marker) is never asked and never reads a line', async () => {
    can.mockReturnValue(false);
    const { c, findMany } = client([]);
    expect(await callGateVerdict(c, ask({ decider: { automation: true } }))).toBe('AUTOMATION');
    expect(findMany).not.toHaveBeenCalled();
  });

  it('the holder of `orders.decide_without_call` (an administrator) passes with no line at all', async () => {
    can.mockImplementation((_u: unknown, key: string) => key === DECIDE_WITHOUT_CALL);
    const { c, findMany } = client([]);
    expect(await callGateVerdict(c, ask())).toBe('BYPASS_KEY');
    expect(findMany).not.toHaveBeenCalled();
  });

  it('the store switch OFF passes; ON when nothing is stored, when another store is the one switched off, and when the read FAILS', async () => {
    can.mockReturnValue(false);
    const off = { callBeforeDecision: { v: 1, stores: { s1: { enabled: false } } } };
    const company = () => `c-${Math.random()}`;
    const a = ask({ companyId: company() });
    expect(await callGateVerdict(client([], off).c, a)).toBe('SWITCH_OFF');
    forgetCallGate(a.companyId);
    expect(await callGateVerdict(client([], null).c, ask({ companyId: company() }))).toBe('BLOCKED');
    expect(await callGateVerdict(client([], off).c, ask({ companyId: company(), storeId: 's2' }))).toBe('BLOCKED');
    expect(await callGateVerdict(client([], 'broken').c, ask({ companyId: company() }))).toBe('BLOCKED');
  });
});

describe('the list and the door agree', () => {
  it('callLoggedOf answers per order from the same rule; null where the gate does not bind her', async () => {
    can.mockReturnValue(false);
    const lines: Line[] = [{ employeeId: ME.id, contactMethod: 'WHATSAPP', result: 'MESSAGE_SENT', createdAt: AFTER }];
    const findMany = vi.fn(async () => lines.map((l) => ({ ...l, orderId: 'o-with' })));
    const c = { orderContactAttempt: { findMany }, company: { findUnique: async () => ({ settings: '{}' }) } } as never;
    const answer = await callLoggedOf(c, { decider: ME, companyId: `c-${Math.random()}`, storeId: 's1', orders: [{ id: 'o-with', claimedAt: CLAIMED }, { id: 'o-without', claimedAt: CLAIMED }] });
    expect(answer?.get('o-with')).toBe(true);
    expect(answer?.get('o-without')).toBe(false);
    expect(await callLoggedOf(c, { decider: { automation: true }, companyId: 'c', storeId: 's1', orders: [] })).toBeNull();
    can.mockReturnValue(true);
    expect(await callLoggedOf(c, { decider: ME, companyId: 'c', storeId: 's1', orders: [{ id: 'o-with' }] })).toBeNull();
  });

  it('the database filter and the pure rule say the same thing for every method × result', () => {
    const methods = ['PHONE', 'WHATSAPP', 'SMS', 'OTHER'];
    const results = ['ANSWERED', 'NO_ANSWER', 'BUSY', 'UNREACHABLE', 'MESSAGE_SENT', 'OPENED', 'CONFIRMED', 'REJECTED', 'CALLBACK_REQUESTED', 'WRONG_NUMBER', 'OTHER', CUSTOMER_CALLBACK_RESULT];
    const or = (COUNTING_LINE_WHERE.OR ?? []) as { result?: string | { notIn: string[] }; contactMethod?: { in: string[] } }[];
    const byFilter = (m: string, r: string) =>
      or.some((p) => {
        const resultOk = typeof p.result === 'string' ? p.result === r : p.result ? !p.result.notIn.includes(r) : true;
        const methodOk = p.contactMethod ? p.contactMethod.in.includes(m) : true;
        return resultOk && methodOk;
      });
    for (const m of methods) for (const r of results) expect(byFilter(m, r), `${m}/${r}`).toBe(lineCountsForTheGate({ contactMethod: m, result: r }));
  });
});

describe('«الزبون ع الخط» is its own type', () => {
  it('is not one of the contact results the quota and the schedule read', () => {
    expect((CONTACT_RESULTS as readonly string[]).includes(CUSTOMER_CALLBACK_RESULT)).toBe(false);
  });
});
