import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { World, at, minutesBefore, piece, pullFrom, rule, stackOf } from './pull-proof-world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * RE2a2 — WHAT THE ENGINE LEAVES ALONE (guards; it wires nothing, so it is not a proof of the registry). Through the real pull: what is held for her stays first; the owner's routing rules still decide who may take which order;
 * the store's saved pull order is the base the rules are laid on; the manual and the AI mode, the new flow being off, a rule nobody gave her, and a document nobody can
 * read all deal TODAY's pull; and the adapter never reads a customer.
 */

let route: () => Promise<Response>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  route = (await import('@/app/api/confirmation/pull/route')).POST;
});
afterAll(() => vi.useRealTimers());

const newest = rule('newest', { blend: 'ORDER', then: [pullFrom(['NEW'], stackOf(piece('NEWEST')))] });

describe('what is held for her stays first', () => {
  it('an order held for her is hers before the rules are asked; a colleague never gets it', async () => {
    const w = new World(['a1', 'a2']);
    w.order({ id: 'oldest', createdAt: minutesBefore(w.now, 600) });
    w.order({ id: 'young', createdAt: minutesBefore(w.now, 5) });
    w.order({ id: 'held', createdAt: minutesBefore(w.now, 300) });
    Object.assign(w.mem.row('order', 'held'), { assignedToId: 'a1', assignedAt: minutesBefore(w.now, 1) });
    w.setEngine([newest]);
    const first = await w.pull(route, 'a1');
    expect(first.id).toBe('held');
    expect(w.line('held')).toMatchObject({ why: 'HELD_FOR_HER' });
    expect(w.line('held')?.engine).toBeUndefined();
    expect((await w.pull(route, 'a2')).id).toBe('young'); // «held» is not hers; the rule's NEWEST decides
  });
});

describe('the owner’s routing rules still bind', () => {
  it('an order routed to a1 is never dealt to a2, whatever the rule’s order wants', async () => {
    const w = new World(['a1', 'a2']);
    w.order({ id: 'routed', createdAt: minutesBefore(w.now, 5), productId: 'p-routed' }); // the newest: the rule would put it first
    w.order({ id: 'plain', createdAt: minutesBefore(w.now, 400) });
    w.mem.insert('confirmationRule', {
      id: 'route-1', companyId: w.ids.companyId, storeId: w.ids.storeId, name: 'منتج لألف', kind: 'ROUTING', userIds: null, jobRoleIds: null, productId: 'p-routed',
      effectiveFrom: new Date('2026-11-01T00:00:00Z'), isActive: true, payload: { toUserIds: ['a1'], fallbackMinutes: 400 }, createdAt: new Date('2026-11-01T00:00:00Z'),
    });
    w.setEngine([newest]);
    expect((await w.pull(route, 'a2')).id).toBe('plain');
    expect((await w.pull(route, 'a1')).id).toBe('routed');
  });
});

describe('today’s settings are the base the rules are laid on', () => {
  it('the saved pull order stands under a rule that only changes the order inside a bucket', async () => {
    const w = new World(['a1']);
    w.order({ id: 'new-1', createdAt: minutesBefore(w.now, 600) });
    w.order({ id: 'retry', createdAt: minutesBefore(w.now, 900), confirmationStatus: 'NO_ANSWER', attempts: 1 });
    w.order({ id: 'def', createdAt: minutesBefore(w.now, 800), confirmationStatus: 'POSTPONED', postponedUntil: minutesBefore(w.now, 5) });
    w.setCenter({ pullOrder: ['NEW', 'NO_ANSWER_DUE', 'DEFERRED_DUE', 'WINBACK'] });
    w.setEngine([newest]);
    const out: (string | null)[] = [];
    for (let i = 0; i < 4; i++) out.push((await w.pull(route, 'a1')).id);
    expect(out).toEqual(['new-1', 'retry', 'def', null]); // not today's default (new, deferred, no-answer): the store's own
  });

  it('with the engine on and no rule reaching her, a store that saved nothing is today’s pull to the line', async () => {
    const w = new World(['a1', 'a2']);
    w.order({ id: 'o1', createdAt: minutesBefore(w.now, 600) });
    w.order({ id: 'o2', createdAt: minutesBefore(w.now, 100) });
    w.setEngine([newest], ['a2']);
    expect((await w.pull(route, 'a1')).id).toBe('o1');
    expect(w.line('o1')).toEqual({ role: 'CONFIRMATION_AGENT', why: 'NEW' }); // not one byte more than today's line
  });
});

describe('today’s pull, whatever the engine says', () => {
  const seed = (w: World): void => {
    w.order({ id: 'old', createdAt: minutesBefore(w.now, 600) });
    w.order({ id: 'young', createdAt: minutesBefore(w.now, 5) });
  };

  it('the new flow off in the store', async () => {
    const w = new World(['a1']);
    seed(w);
    w.setCenter({ agentFlow: 'OLD' });
    w.setEngine([newest]);
    expect((await w.pull(route, 'a1')).id).toBe('old');
  });

  // RE2a3: the AI mode now pulls by the engine too (its own proof: `the-ai-judge-reads-the-same-resolver.proof.test.ts`); only the manual mode keeps today's order.
  it('the manual mode deals by today’s order, not the engine’s', async () => {
    for (const mode of ['MANUAL'] as const) {
      const w = new World(['a1']);
      seed(w);
      w.setCenter({ mode });
      w.setEngine([newest]);
      expect((await w.pull(route, 'a1')).id).toBe('old');
      expect(w.line('old')?.engine).toBeUndefined();
    }
  });

  it('a stored engine this build cannot read, or an empty document', async () => {
    const w = new World(['a1']);
    seed(w);
    const settings = JSON.parse(w.mem.row('company', w.ids.companyId).settings) as Record<string, unknown>;
    w.mem.row('company', w.ids.companyId).settings = JSON.stringify({ ...settings, rulesEngine: { v: 99 } });
    vi.advanceTimersByTime(31_000);
    expect((await w.pull(route, 'a1')).id).toBe('old');
    w.setEngine([]);
    expect((await w.pull(route, 'a1')).id).toBe('young');
  });

  it('a rule nobody is assigned', async () => {
    const w = new World(['a1']);
    seed(w);
    w.setEngine([newest], []);
    expect((await w.pull(route, 'a1')).id).toBe('old');
  });
});

describe('the adapter reads no customer', () => {
  const code = (file: string): string =>
    readFileSync(join(__dirname, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  it.each(['pull.ts', 'pull-filter.ts'])('%s names no customer field', (file) => {
    expect(code(file)).not.toMatch(/customer|fullName|phone|rawPhone|[aA]ddress|\bcity\b|email/);
  });
  it('the window selects only ids, times, counts, the source, product, offer, region, the order’s own value, the postponement count and the CODE, the time and the measured seconds of the last contact attempt', () => {
    const select = /const WINDOW_SELECT = \{([\s\S]*?)\} satisfies/.exec(code('pull.ts'))?.[1] ?? '';
    const names = [...select.matchAll(/\b([a-zA-Z_]+):/g)].map((m) => m[1]).sort();
    expect(names).toEqual(['_count', 'attemptNumber', 'channel', 'confirmationStatus', 'contactAttempts', 'contactAttempts', 'createdAt', 'createdAt', 'currency', 'durationSeconds', 'id', 'kind', 'nextFollowUpAt', 'offerId', 'orderBy', 'postponeCount', 'postponedUntil', 'productId', 'regionId', 'rejectionReason', 'result', 'select', 'select', 'select', 'source', 'take', 'totalAmount'].sort());
  });
  it('no model, no network: the adapter imports none', () => {
    expect(code('pull.ts')).not.toMatch(/ai-chat|aiChat|fetch\(|openai/i);
    void at;
  });
});
