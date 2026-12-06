import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { holdTwinsForPuller } from './twins-follow-the-pull';

/**
 * P1b — the grep gate. «The code knows no case»: a number that decides WHO is dealt WHAT, or WHEN an order moves, is the owner's (a rule, or a per-company number in «أرقام اللعبة»),
 * not a constant in the pull or the intake doors. This freezes what the audit of 5/12 found in those files: every numeric constant is listed with where it goes. A NEW one fails
 * until it is listed here with its reason — which is the moment somebody has to decide whether it is the owner's.
 *   TECHNICAL — a page size, a cache, a window of rows read: it changes no answer, only how much is read at once.
 *   OWNER     — already the owner's number (the constant is only its default).
 *   P4        — the duplicates function (`rules-engine/duplicates/*`) holds no window, number of days or door: the window is the owner's `DUPLICATE_WINDOW` (absent = the store-day); only two read ceilings are technical.
 *   P3        — (none left: the list's days and shifts became the owner's rule «سياسة قوايم الاسترجاع», `rules-engine/list-policy.ts`).
 *   LATER     — a business number still in code, scheduled to leave it with the phase that rewrites the reader.
 */
const FILES = [
  'confirmation-queue.ts', 'winback-private-list.ts', 'winback-pool-pull.ts', 'winback-auto-drop.ts', 'winback-backlog-release.ts', 'twins-follow-the-pull.ts', 'reserve-returning-customers.ts',
  'public-order.ts', 'v1/order-intake.ts', 'telegram/order-creation.ts', 'confirmation-center/center-pull.ts', 'confirmation-center/pull-decision.ts', 'confirmation-center/rules-engine/pull.ts', 'confirmation-center/rules-engine/duplicates/intake.ts', 'confirmation-center/rules-engine/duplicates/decide.ts', 'confirmation-center/rules-engine/duplicates/plan.ts', 'confirmation-center/rules-engine/duplicates/shape.ts', 'confirmation-center/rules-engine/duplicates/yesterday.ts',
];

const KNOWN: Record<string, 'TECHNICAL' | 'OWNER' | 'P3' | 'LATER'> = {
  'confirmation-queue.ts:POSTPONE_LEAD_DAYS': 'LATER',
  'confirmation-queue.ts:RETURNED_PRESS_GRACE_MS': 'TECHNICAL',
  'confirmation-queue.ts:ROUNDS_RELEASE_LIMIT': 'TECHNICAL',
  'confirmation-queue.ts:PULL_ROUNDS_RELEASE_LIMIT': 'TECHNICAL',
  'confirmation-queue.ts:ROUNDS_SCAN_PAGE': 'TECHNICAL',
  'confirmation-queue.ts:RETRY_SCAN_PAGE': 'TECHNICAL',
  'confirmation-queue.ts:RETRY_SCAN_WARN_AT': 'TECHNICAL',
  'winback-private-list.ts:DAY_MS': 'TECHNICAL',
  'winback-pool-pull.ts:DAY_MS': 'TECHNICAL',
  'winback-pool-pull.ts:WINBACK_WINDOW': 'TECHNICAL',
  'winback-pool-pull.ts:READY_TRIES': 'TECHNICAL',
  'winback-auto-drop.ts:AUTO_DROP_GRACE_DAYS': 'LATER',
  'winback-auto-drop.ts:AUTO_DROP_PER_RUN': 'LATER',
  'winback-auto-drop.ts:SCAN': 'TECHNICAL',
  'winback-auto-drop.ts:DAY': 'TECHNICAL',
  'confirmation-center/center-pull.ts:CACHE_MS': 'TECHNICAL',
  'confirmation-center/center-pull.ts:PLAN_WINDOW': 'TECHNICAL',
  // How far down the pool the saved plan reads, a window at a time, before it gives up: a read bound (the cadence's own RETRY_SCAN_PAGE), not a rule.
  'confirmation-center/center-pull.ts:PLAN_SCAN_MAX': 'TECHNICAL',
  'confirmation-center/rules-engine/pull.ts:PULL_WINDOW': 'TECHNICAL',
  'confirmation-center/rules-engine/pull.ts:CACHE_MS': 'TECHNICAL',
  // P4: the ceilings of a read (rows), not a rule — the window, the verdicts and the situation are the owner's data.
  'confirmation-center/rules-engine/duplicates/intake.ts:MAX_CANDIDATES': 'TECHNICAL',
  'confirmation-center/rules-engine/duplicates/yesterday.ts:MAX_DUP_ORDERS': 'TECHNICAL',
};

const ROOT = join(__dirname);
const found = (): string[] =>
  FILES.flatMap((f) => [...readFileSync(join(ROOT, f), 'utf8').matchAll(/^(?:export )?const ([A-Z][A-Z0-9_]*) *(?::[^=]+)?= *[0-9_.* ]+(?:;|\/\/|\/\*)/gm)].map((m) => `${f}:${m[1]}`));

describe('the pull and the intake doors hold no hidden business number', () => {
  it('every numeric constant in them is listed with where it goes', () => {
    expect(found().filter((k) => !(k in KNOWN)), 'a new number: is it the owner’s? list it here with TECHNICAL / OWNER / P3 / LATER').toEqual([]);
  });
  it('and a listed one still exists', () => {
    const now = new Set(found());
    expect(Object.keys(KNOWN).filter((k) => !now.has(k))).toEqual([]);
  });
});

describe('the twins held in one pull are the owner’s number', () => {
  const take = async (stored: unknown): Promise<number | undefined> => {
    const findMany = vi.fn(async () => []);
    const tx = { order: { findMany }, company: { findUnique: vi.fn(async () => ({ settings: stored === undefined ? null : JSON.stringify(stored) })) } };
    await holdTwinsForPuller(tx as never, { scope: { companyId: 'c-twins', storeId: 's' }, customerId: 'cu', pulled: { id: 'o1' }, agentId: 'a1', room: 100, now: new Date() });
    return (findMany.mock.calls[0] as unknown as [{ take: number }])[0].take;
  };
  it('nothing stored: 50 as before; the owner sets 3: 3', async () => {
    expect(await take(undefined)).toBe(50);
  });
  it('the owner’s number is read (a different company id, so the reader’s cache is not shared)', async () => {
    const findMany = vi.fn(async () => []);
    const tx = { order: { findMany }, company: { findUnique: vi.fn(async () => ({ settings: JSON.stringify({ gameNumbers: { twinsHeldMax: 3 } }) })) } };
    await holdTwinsForPuller(tx as never, { scope: { companyId: 'c-owner-3', storeId: 's' }, customerId: 'cu', pulled: { id: 'o1' }, agentId: 'a1', room: 100, now: new Date() });
    expect((findMany.mock.calls[0] as unknown as [{ take: number }])[0].take).toBe(3);
  });
});
