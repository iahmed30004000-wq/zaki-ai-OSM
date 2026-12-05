import { World, minutesBefore, pullFrom, rule } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * FIX-F1 · G24 — «افحص موظفة» AGREES WITH THE REAL PULL ON THE WIN-BACK AND RETURNS BASKETS. The check used to count only the three shared baskets, so for a rule that pulls from RETURNS it said
 * «ما في طلب مناسب» while the real pull handed her the replacement of a returned parcel. The proof: the real `POST /api/confirmation/pull` (injected clock) and the real `…/rules-engine/check`
 * over the replay's strict database, on the same world. The check reads the pull's own pool reading and `queueOf` — no second copy of the logic, no customer field in the answer.
 */
vi.mock('@/lib/audit', () => ({ logAudit: async () => undefined }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) }));

let pullRoute: () => Promise<Response>;
let check: (r: Request) => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  pullRoute = (await import('@/app/api/confirmation/pull/route')).POST;
  check = (await import('@/app/api/settings/confirmation-center/rules-engine/check/route')).GET;
});
afterAll(() => vi.useRealTimers());

const CHECK = '/api/settings/confirmation-center/rules-engine/check?agentId=a1';
const policy = (returnsAfterDays?: number) => ({ afterDays: 14, reasons: [], discounts: [], ...(returnsAfterDays === undefined ? {} : { returnsAfterDays }) });
const world = (): World => {
  const w = new World(['a1']);
  w.setCenter({ winback: policy(3) });
  w.switchWinbackRules(true);
  w.switchWinbackPull(true);
  w.checkIn('a1');
  return w;
};
type Told = { stops: string[]; pullFrom: string | null; sentenceAr: string; buckets: { bucket: string; waiting: number | null }[] };

describe('check-employee and the real pull agree on the baskets the shared three do not cover', () => {
  it('a returned parcel’s replacement due + a RETURNS rule ⇒ check says she would be handed from «RETURNS», and the real pull hands it', async () => {
    const w = world();
    w.returned({ id: 'r-5', returnedDaysAgo: 5 });
    w.setEngine([rule('returns', { then: [pullFrom(['RETURNS'])] })]);
    const told = (await w.ask(check, CHECK)).body as unknown as Told;
    expect(told.stops).toEqual([]);
    expect(told.pullFrom).toBe('RETURNS');
    expect(told.sentenceAr).not.toContain('ما في طلب مناسب');
    expect(told.buckets.map((b) => [b.bucket, b.waiting])).toEqual([['RETURNS', 1]]);
    expect(JSON.stringify(told)).not.toContain('r-5');
    const dealt = await w.pull(pullRoute, 'a1');
    expect(dealt.id).toBe('r-5');
    expect(w.line('r-5')).toMatchObject({ engine: { bucket: 'RETURNS' } });
    // Nothing is left: check and the pull both say so.
    const after = (await w.ask(check, CHECK)).body as unknown as Told;
    expect(after.pullFrom).toBeNull();
    expect((await w.pull(pullRoute, 'a1')).status).toBe(404);
    expect(w.faults).toEqual([]);
  });

  it('the win-back baskets: a lost order due ⇒ check names WINBACK_OLD and the pull deals it', async () => {
    const w = world();
    w.winback({ id: 'wb-1', lostDaysAgo: 30 });
    w.mem.row('order', 'wb-1').winbackTerms = { v: 1, reason: 'PRICE', returned: false, productId: 'p1', selected: null };
    w.setEngine([rule('wb', { then: [pullFrom(['NEW', 'WINBACK_OLD', 'WINBACK_NEW'])] })]);
    const told = (await w.ask(check, CHECK)).body as unknown as Told;
    expect(told.pullFrom).toMatch(/^WINBACK_(OLD|NEW)$/);
    expect(told.buckets.find((b) => b.bucket === told.pullFrom)?.waiting).toBe(1);
    expect((await w.pull(pullRoute, 'a1')).id).toBe('wb-1');
    expect(w.line('wb-1')).toMatchObject({ engine: { bucket: told.pullFrom } });
  });

  it('with no «returns after N days» the RETURNS basket is empty for both — check does not promise it', async () => {
    const w = new World(['a1']);
    w.setCenter({ winback: policy() });
    w.switchWinbackRules(true);
    w.switchWinbackPull(true);
    w.checkIn('a1');
    w.returned({ id: 'r-5', returnedDaysAgo: 5 });
    w.setEngine([rule('returns', { then: [pullFrom(['RETURNS'])] })]);
    const told = (await w.ask(check, CHECK)).body as unknown as Told;
    expect(told.pullFrom).toBeNull();
    expect((await w.pull(pullRoute, 'a1')).status).toBe(404);
  });

  it('the shared baskets still count as before', async () => {
    const w = world();
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 60) });
    w.setEngine([rule('new', { then: [pullFrom(['NEW'])] })]);
    const told = (await w.ask(check, CHECK)).body as unknown as Told;
    expect(told.pullFrom).toBe('NEW');
    expect((await w.pull(pullRoute, 'a1')).id).toBe('new-1');
  });
});
