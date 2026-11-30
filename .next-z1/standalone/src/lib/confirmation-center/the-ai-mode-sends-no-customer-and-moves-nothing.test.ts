import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE AI MODE OF THE CONFIRMATION CENTRE, DRIVEN WHOLE (stage 7).
 *
 * The real `askAiForSuggestions` → the real `aiChat` → a `fetch` that keeps what left the process. The database is a double that gives back EVERY column of every
 * row whatever was selected — names, phones, addresses, notes — so the proof does not lean on a `select`: even a read that returned a person may not put him in
 * the request.
 *
 *   A. what leaves: exactly the system wording and the built payload; every key on a list, every string a fixed word or an id of this request;
 *   B. off is off: any mode but «ذكي», and any failure to know it, calls nobody;
 *   C. asking moves nothing: the only table written is the decision log; every failure of the model leaves one line and the rules;
 *   D. «نفّذ الاقتراح»: a person's press, judged again, guarded at the write;
 *   E. nothing but that press can reach the hand-over.
 * ═══════════════════════════════════════════════════════════════════════
 */

const NOW = new Date('2026-11-30T09:00:00.000Z'); // 12:00 in the store's day

/** Everything about people that sits in the rows and must never leave. */
const PERSON = {
  fullName: 'زبون-ألف-الكامل',
  phone: '0790000001',
  rawPhone: '+962790000001',
  altPhone: '0780000002',
  address: 'حي-الاختبار شارع 7 بناية 3',
  deliveryAddress: 'جنب-مدرسة-الاختبار',
  city: 'مدينة-الاختبار',
  region: 'منطقة-الاختبار',
  customerNotes: 'ملاحظة-حرة-عن-الزبون',
  internalNotes: 'ملاحظة-داخلية-حرة',
  rejectionNote: 'سبب-مكتوب-باليد',
  note: 'ملاحظة-على-المكالمة',
};
const STAFF = ['موظفة-ألف', 'موظفة-باء'];
const PRODUCT_NAME = 'منتج-جيم-السري';

interface Row {
  [key: string]: unknown;
}

const h = vi.hoisted(() => ({
  state: {
    mode: 'AI' as string,
    companyRead: 'ok' as 'ok' | 'throws' | 'unreadable',
    orders: [] as Record<string, unknown>[],
    decisions: [] as Record<string, unknown>[],
    attempts: [] as Record<string, unknown>[],
    onDuty: ['agent-uuid-1', 'agent-uuid-2'],
    load: {} as Record<string, number>,
    casWins: true,
  },
  calls: [] as { model: string; method: string; args: unknown }[],
  audit: [] as Record<string, unknown>[],
}));

const WRITES = new Set(['create', 'createMany', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany']);
const written = () => h.calls.filter((c) => WRITES.has(c.method)).map((c) => `${c.model}.${c.method}`);

vi.mock('@/lib/db', () => {
  const matches = (row: Record<string, unknown>, where: Record<string, unknown> | undefined) =>
    Object.entries(where ?? {}).every(([key, want]) => {
      if (want === undefined || key === 'companyId' || key === 'storeId') return true;
      if (want && typeof want === 'object' && 'in' in want) return (want as { in: unknown[] }).in.includes(row[key]);
      return typeof want === 'object' && want !== null ? true : row[key] === want;
    });
  const idsAsked = (where: unknown): string[] | null => {
    const w = where as { AND?: { id?: string | { in: string[] } }[]; id?: string | { in: string[] } };
    const id = w?.id ?? w?.AND?.find((part) => part?.id !== undefined)?.id;
    return typeof id === 'string' ? [id] : id ? id.in : null;
  };
  const answer = async (model: string, method: string, args: Record<string, unknown>): Promise<unknown> => {
    const where = args?.where as Record<string, unknown> | undefined;
    if (model === 'company') {
      if (h.state.companyRead === 'throws') throw new Error('down');
      const settings = {
        v: 1,
        stores: {
          s1: {
            v: 1,
            effectiveAt: '2026-11-01T00:00:00.000Z',
            savedAt: '2026-11-01T00:00:00.000Z',
            byUserId: null,
            previous: [],
            current:
              h.state.companyRead === 'unreadable'
                ? { mode: 'AI', somethingNewer: true }
                : { mode: h.state.mode, manualSubMode: 'SUPERVISOR_ASSIGNS', pullOrder: null, noAnswerPlan: null, forced: { noAnswer: null, winback: null }, winback: null, numbers: null },
          },
        },
      };
      return { settings: JSON.stringify({ confirmationCenter: settings }) };
    }
    if (model === 'systemSetting') return null;
    if (model === 'attendanceMark') return h.state.onDuty.map((userId) => ({ userId, kind: 'CHECK_IN', at: new Date('2026-11-30T07:00:00.000Z') }));
    if (model === 'orderContactAttempt') {
      const ids = (where?.orderId as { in?: string[] })?.in;
      return ids ? h.state.attempts.filter((a) => ids.includes(a.orderId as string)) : h.state.attempts;
    }
    if (model === 'product') return [{ id: 'product-uuid-1', name: PRODUCT_NAME }];
    if (model === 'user') return [];
    if (model === 'order') {
      if (method === 'groupBy') {
        const by = (args.by as string[]).join(',');
        if (by === 'customerId,shippingStatus') return [{ customerId: 'customer-uuid-1', shippingStatus: 'DELIVERED', _count: { _all: 2 }, ...PERSON }];
        if (by === 'confirmedById,productId') return [{ confirmedById: 'agent-uuid-1', productId: 'product-uuid-1', _count: { _all: 7 } }];
        if (by === 'currentOwnerId,productId') return [{ currentOwnerId: 'agent-uuid-2', productId: 'product-uuid-1', _count: { _all: 1 } }];
        // A typed reason in an old row: it may only ever leave as «OTHER».
        return [{ rejectionReason: PERSON.rejectionNote, _count: { _all: 3 } }, { rejectionReason: 'PRICE_TOO_HIGH', _count: { _all: 4 } }];
      }
      if (method === 'updateMany') {
        if (!h.state.casWins) return { count: 0 };
        const row = h.state.orders.find((o) => o.id === where?.id);
        if (!row || row.claimedById) return { count: 0 };
        Object.assign(row, { claimedById: (args.data as Row).claimedById });
        return { count: 1 };
      }
      const select = (args.select ?? {}) as Record<string, unknown>;
      if (select.replaces) return [{ confirmationStatus: 'CONFIRMED', replaces: { rejectionReason: PERSON.customerNotes }, ...PERSON }];
      // The orders somebody holds (the colleague check, «given other than new»).
      if (where && typeof where.claimedById === 'object' && where.claimedById !== null) return h.state.orders.filter((o) => o.claimedById);
      // «held for somebody»
      if (select.assignedToId) return [];
      const asked = idsAsked(where);
      const text = JSON.stringify(where);
      const postponed = text.includes('"confirmationStatus":"POSTPONED"');
      const rung = text.includes('"some":{}');
      const never = text.includes('"contactAttempts":{"none":{}}');
      return h.state.orders.filter((o) => {
        if (o.claimedById) return false;
        if (asked && !asked.includes(o.id as string)) return false;
        const bucket = postponed ? 'DEFERRED_DUE' : rung ? 'NO_ANSWER_DUE' : never ? 'NEW' : null;
        return bucket === null || o.testBucket === bucket;
      });
    }
    if (model === 'aiDistributionDecision') {
      if (method === 'findMany') return h.state.decisions.filter((d) => matches(d, where));
      if (method === 'findFirst') return h.state.decisions.find((d) => matches(d, where)) ?? null;
      if (method === 'createMany') {
        for (const row of args.data as Row[]) {
          h.state.decisions.push({ id: `0000000${h.state.decisions.length}-0000-4000-8000-000000000000`, createdAt: NOW, discount: null, ...row });
        }
        return { count: (args.data as Row[]).length };
      }
      if (method === 'updateMany') {
        const rows = h.state.decisions.filter((d) => matches(d, where));
        for (const row of rows) Object.assign(row, args.data as Row);
        return { count: rows.length };
      }
    }
    if (method === 'create') return { id: 'new' };
    if (method === 'count') return 0;
    return [];
  };
  const db: unknown = new Proxy(
    {},
    {
      get(_t, model: string) {
        if (model === 'then') return undefined;
        if (model === '$transaction') {
          // All or nothing, as the real one: a throw inside puts the rows back.
          return async (fn: (tx: unknown) => Promise<unknown>) => {
            const before = { decisions: h.state.decisions.map((d) => ({ ...d })), orders: h.state.orders.map((o) => ({ ...o })), calls: h.calls.length };
            try {
              return await fn(db);
            } catch (error) {
              h.state.decisions = before.decisions;
              h.state.orders = before.orders;
              h.calls.splice(before.calls);
              throw error;
            }
          };
        }
        return new Proxy(
          {},
          {
            get(_d, method: string) {
              return async (args: Record<string, unknown>) => {
                h.calls.push({ model, method, args });
                return answer(model, method, args);
              };
            },
          }
        );
      },
    }
  );
  return { db };
});

vi.mock('@/lib/confirmation-center/desk-context', () => ({
  readDeskAgents: async () =>
    ['agent-uuid-1', 'agent-uuid-2'].map((id, i) => ({ id, name: STAFF[i], workFrom: 540, workTo: 1260, takesWinback: true, noAnswerHour: null, winbackHour: null, ...PERSON })),
}));
vi.mock('@/lib/notification-audience', () => ({
  resolveAudience: async () => ['agent-uuid-1', 'agent-uuid-2'].map((id) => ({ id, keys: ['confirmation.work', 'confirmation.pull', 'orders.confirm'] })),
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  can: (user: { keys?: string[] }, key: string) => !!user.keys?.includes(key),
  authorize: (user: { keys?: string[] }, key: string) => ({ allowed: !!user.keys?.includes(key) }),
}));
vi.mock('@/lib/confirmation-queue', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-queue')>()),
  readReturnsMode: async () => null,
  ownedCounts: async (_tx: unknown, _s: unknown, userId: string) => ({ total: h.state.load[userId] ?? 0, heldForHer: 0, withoutAttempt: 0 }),
}));
vi.mock('@/lib/confirmation-rule-settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/confirmation-rule-settings')>()),
  confirmationRuleOnce: () => async () => ({ hand: 3 }),
}));
vi.mock('@/lib/employee-numbers', async (orig) => ({
  ...(await orig<typeof import('@/lib/employee-numbers')>()),
  confirmationRulesOnce: () => async () => [],
  employeeNumbers: async () => ({ hand: { value: 3 } }),
}));
vi.mock('@/lib/routing-staff', () => ({ routingWhereForPuller: async () => null }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: async (id: string) => ({ allowed: true, order: { id, version: 1, currentOwnerId: null } }),
}));
vi.mock('@/lib/twins-follow-the-pull', () => ({ lockCustomerForPull: async () => {}, holdTwinsForPuller: async () => [] }));
vi.mock('@/lib/audit', () => ({ logAudit: async (row: Record<string, unknown>) => void h.audit.push(row) }));
vi.mock('@/lib/ai-spend', async (orig) => ({ ...(await orig<typeof import('@/lib/ai-spend')>()), assertUnderCap: async () => {}, recordUsage: async () => {} }));

import { resolvePrompt } from '@/lib/ai-prompts';
import type { SessionUser } from '@/types/auth';
import { AI_APPLY_REASON, applyAiDecisions } from './ai-apply';
import { parseAiAnswer } from './ai-model';
import type { AiPayload } from './ai-payload';
import { askAiForSuggestions } from './ai-suggest';

const orderRow = (n: number, bucket: string, over: Row = {}): Row => ({
  id: `order-uuid-${n}`,
  orderNumber: `TEST-ORD-${n}`,
  customerId: `customer-uuid-${n}`,
  productId: 'product-uuid-1',
  createdAt: new Date(NOW.getTime() - n * 3_600_000),
  testBucket: bucket,
  claimedById: null,
  version: 1,
  productNameSnapshot: PRODUCT_NAME,
  totalAmount: 45,
  customer: { ...PERSON },
  ...PERSON,
  ...over,
});

interface Sent {
  url: string;
  headers: string;
  body: string;
}
let sent: Sent[] = [];
let reply: (payload: AiPayload) => Response | Promise<Response>;
const realFetch = globalThis.fetch;

const answerWith = (content: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }), { status: 200 });

/** Gives every order of the payload to the first agent that works, one reason each. */
const sensibleAnswer = (payload: AiPayload) =>
  answerWith({
    decisions: payload.orders.map((o, i) => ({ order: o.id, agent: payload.agents[i % 2].id, at: null, discount: null, reason: `${payload.agents[i % 2].id} أحسن وحدة لـ ${o.id}` })),
  });

beforeEach(() => {
  h.state.mode = 'AI';
  h.state.companyRead = 'ok';
  h.state.orders = [orderRow(1, 'NEW'), orderRow(2, 'NEW'), orderRow(3, 'NO_ANSWER_DUE')];
  h.state.decisions = [];
  h.state.attempts = [{ orderId: 'order-uuid-3', employeeId: 'agent-uuid-1', result: 'NO_ANSWER', createdAt: new Date(NOW.getTime() - 4 * 3_600_000), ...PERSON }];
  h.state.onDuty = ['agent-uuid-1', 'agent-uuid-2'];
  h.state.load = {};
  h.state.casWins = true;
  h.calls.length = 0;
  h.audit.length = 0;
  sent = [];
  reply = sensibleAnswer;
  // An OUTSIDE provider: the case in which «nothing about a customer» has to be true.
  process.env.OPENROUTER_API_KEY = 'test-key-not-a-real-one';
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(url), headers: JSON.stringify(init?.headers ?? {}), body: String(init?.body ?? '') });
    const user = JSON.parse(JSON.parse(String(init?.body)).messages[1].content) as AiPayload;
    return reply(user);
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.OPENROUTER_API_KEY;
});

const COUNTRY = { timezone: 'Asia/Amman', workHoursStart: '09:00', workHoursEnd: '21:00', weekendDays: [] };
const ask = () => askAiForSuggestions({ companyId: 'c1', storeId: 's1', country: COUNTRY, userId: 'lead-1', now: NOW }, () => NOW);

// ═══════════════════ A. what leaves ═══════════════════

const ALLOWED_KEYS = new Set([
  'now', 'limits', 'oneAgentAlwaysOnNew', 'minGapMinutes', 'noAnswerAttempts', 'day', 'when', 'afterMinutes', 'at', 'who',
  'answerRateByHour', 'hour', 'calls', 'answered',
  'agents', 'id', 'workFrom', 'workTo', 'inHand', 'handLimit', 'takesWinback', 'forcedHours', 'bucket', 'from', 'to', 'byProduct', 'product', 'confirmed', 'refused',
  'orders', 'ageHours', 'noAnswerCount', 'minutesSinceLastNoAnswer', 'customerDelivered', 'customerReturned', 'winback', 'cancelReason', 'offers', 'maxDiscount', 'kind', 'value',
  'cancelReasons', 'reason', 'count', 'winbackResults', 'offered',
]);
const FIXED_WORDS = new Set(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK', 'PERCENT', 'AMOUNT', 'OTHER', 'PRICE_TOO_HIGH', 'SAME', 'NEXT', 'SECOND_NEXT', 'ANY', 'HANDLER_HOUR', 'AFTER', 'AT']);
const MINTED = /^[oapf]\d{1,3}$/;
const CLOCK = /^\d{2}:\d{2}$/;

function walk(value: unknown, at: string, problems: string[]) {
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) problems.push(`${at}: not a number`);
    return;
  }
  if (typeof value === 'string') {
    if (!FIXED_WORDS.has(value) && !MINTED.test(value) && !CLOCK.test(value)) problems.push(`${at}: «${value}»`);
    return;
  }
  if (Array.isArray(value)) return value.forEach((v, i) => walk(v, `${at}[${i}]`, problems));
  for (const [key, v] of Object.entries(value as Row)) {
    if (!ALLOWED_KEYS.has(key)) problems.push(`${at}.${key}: a key nobody listed`);
    walk(v, `${at}.${key}`, problems);
  }
}

describe('A — what leaves the process', () => {
  it('is one request: the system wording and the payload, and nothing beside them', async () => {
    await expect(ask()).resolves.toMatchObject({ status: 'ANSWERED' });
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0].body);
    expect(Object.keys(body).sort()).toEqual(['messages', 'model', 'response_format']);
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0]).toEqual({ role: 'system', content: resolvePrompt('distribution', {}) });
    expect(body.messages[1].role).toBe('user');
    expect(typeof body.messages[1].content).toBe('string');
  });

  it('carries only listed keys, and only fixed words, hours and ids minted for this request', async () => {
    await ask();
    const payload = JSON.parse(JSON.parse(sent[0].body).messages[1].content) as AiPayload;
    const problems: string[] = [];
    walk(payload, 'payload', problems);
    expect(problems).toEqual([]);
    expect(payload.orders.map((o) => o.id).sort()).toEqual(['o1', 'o2', 'o3']);
    expect(payload.agents.map((a) => a.id).sort()).toEqual(['a1', 'a2']);
    // And it is not empty of what the AI is meant to read.
    expect(payload.cancelReasons).toEqual([{ reason: 'OTHER', count: 3 }, { reason: 'PRICE_TOO_HIGH', count: 4 }]);
    expect(payload.winbackResults).toEqual([{ reason: 'OTHER', offered: 1, confirmed: 1 }]);
    expect(payload.orders.some((o) => o.customerDelivered === 2)).toBe(true);
  });

  it('NEGATIVE: not a name, a phone, an address, a city, a note, a staff name, a product name, an order number or a database id — anywhere in the request', async () => {
    await ask();
    const everything = `${sent[0].url}\n${sent[0].headers}\n${sent[0].body}`;
    const banned = [...Object.values(PERSON), ...STAFF, PRODUCT_NAME, 'TEST-ORD', 'order-uuid', 'customer-uuid', 'agent-uuid', 'product-uuid', 'lead-1'];
    for (const secret of banned) expect(everything, secret).not.toContain(secret);
  });

  it('the walk can fail: a name slipped into the payload is caught', () => {
    const problems: string[] = [];
    walk({ orders: [{ id: 'o1', customerName: PERSON.fullName }] }, 'payload', problems);
    expect(problems).toHaveLength(2);
  });

  it('no select of the AI mode asks the database for a person', async () => {
    await ask();
    const selects = h.calls.map((c) => JSON.stringify((c.args as { select?: unknown })?.select ?? {})).join('\n');
    expect(selects).not.toMatch(/fullName|phone|address|city|[Nn]otes?"|"note"/i);
  });
});

// ═══════════════════ B. off is off ═══════════════════

describe('B — the mode is off: nobody is asked', () => {
  it.each(['RULES', 'MANUAL'])('%s', async (mode) => {
    h.state.mode = mode;
    await expect(ask()).resolves.toEqual({ status: 'OFF' });
    expect(sent).toEqual([]);
    expect(written()).toEqual([]);
    // Nothing of the queue is even read.
    expect(h.calls.map((c) => c.model)).toEqual(['company']);
  });

  it.each(['throws', 'unreadable'] as const)('settings that %s are «off», never «on»', async (how) => {
    h.state.companyRead = how;
    await expect(ask()).resolves.toEqual({ status: 'OFF' });
    expect(sent).toEqual([]);
    expect(written()).toEqual([]);
  });

  it('nobody on duty, or an empty queue: nobody is asked either', async () => {
    h.state.onDuty = [];
    await expect(ask()).resolves.toEqual({ status: 'NOBODY_ON_DUTY' });
    h.state.onDuty = ['agent-uuid-1'];
    h.state.orders = [];
    await expect(ask()).resolves.toEqual({ status: 'EMPTY_QUEUE' });
    expect(sent).toEqual([]);
  });

  it('switched off while the model was thinking: its answer is not offered', async () => {
    reply = (payload) => {
      h.state.mode = 'RULES';
      return sensibleAnswer(payload);
    };
    await expect(ask()).resolves.toEqual({ status: 'OFF' });
    expect(written()).toEqual([]);
  });
});

// ═══════════════════ C. asking moves nothing ═══════════════════

describe('C — asking writes the decision log and nothing else', () => {
  it('stores each decision with its order, agent and reason, in words', async () => {
    await ask();
    expect([...new Set(written())].sort()).toEqual(['aiDistributionDecision.createMany', 'aiDistributionDecision.updateMany']);
    const rows = h.state.decisions;
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.status).toBe('SUGGESTED');
      expect(String(row.orderId)).toMatch(/^order-uuid-/);
      expect(String(row.agentId)).toMatch(/^agent-uuid-/);
      // The ids of the request are turned back into what the supervisor reads.
      expect(String(row.reason)).toMatch(/موظفة-.+ أحسن وحدة لـ TEST-ORD-/);
      expect(row).toMatchObject({ provider: 'OPENROUTER', createdById: 'lead-1', discount: null });
    }
  });

  it('keeps what broke a limit as discarded, with why, and offers none of it', async () => {
    h.state.load = { 'agent-uuid-1': 3 };
    await ask();
    const discarded = h.state.decisions.filter((d) => d.status === 'DISCARDED');
    expect(discarded.length).toBeGreaterThan(0);
    for (const row of discarded) expect(row.refusalCode).toBe('HAND_FULL');
    expect(h.state.decisions.filter((d) => d.status === 'SUGGESTED').every((d) => d.agentId === 'agent-uuid-2')).toBe(true);
  });

  it('a discount on an order that is not winback is discarded, and so is an id the model made up', async () => {
    reply = (p) =>
      answerWith({
        decisions: [
          { order: p.orders[0].id, agent: 'a1', at: null, discount: { offer: 'f1', kind: 'PERCENT', value: 50 }, reason: 'x' },
          { order: 'o99', agent: 'a1', at: null, discount: null, reason: 'y' },
        ],
      });
    await expect(ask()).resolves.toMatchObject({ status: 'ANSWERED', suggested: 0, discarded: 2 });
    expect(h.state.decisions.map((d) => d.refusalCode).sort()).toEqual(['DISCOUNT_NOT_WINBACK', 'UNKNOWN_ORDER']);
  });

  it('a newer answer retires what was waiting', async () => {
    await ask();
    await ask();
    expect(h.state.decisions.filter((d) => d.status === 'SUGGESTED')).toHaveLength(3);
    expect(h.state.decisions.filter((d) => d.status === 'STALE' && d.refusalCode === 'REPLACED')).toHaveLength(3);
  });

  it.each([
    ['the network is down', () => { throw new Error('network down'); }, 'PROVIDER_ERROR'],
    ['the provider answers 500', () => new Response('boom', { status: 500 }), 'PROVIDER_ERROR'],
    ['it takes too long', () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); }, 'TIMEOUT'],
    ['the answer is prose', () => answerWith('أكيد! هي التوزيعة'), 'BAD_ANSWER'],
    ['the answer has another shape', () => answerWith({ result: [] }), 'BAD_ANSWER'],
  ] as const)('%s → one «FAILED» line, no suggestion, no order touched', async (_name, how, code) => {
    reply = how as () => Response;
    await expect(ask()).resolves.toEqual({ status: 'FALLBACK', code });
    expect(h.state.decisions).toHaveLength(1);
    expect(h.state.decisions[0]).toMatchObject({ status: 'FAILED', refusalCode: code, orderId: null });
    expect(written().filter((w) => !w.startsWith('aiDistributionDecision.'))).toEqual([]);
  });

  it('reads an answer strictly: a half-readable discount spoils its decision', () => {
    expect(parseAiAnswer('```json\n{"decisions":[]}\n```')).toEqual([]);
    expect(parseAiAnswer('{"decisions":[{"order":"o1","agent":"a1","discount":{"offer":"f1","kind":"PERCENT","value":"10"}}]}')).toBeNull();
    expect(parseAiAnswer('not json')).toBeNull();
  });
});

// ═══════════════════ D. the person's press ═══════════════════

const lead = { id: 'lead-1', name: 'قائدة', keys: ['confirmation.reassign', 'confirmation.supervise', 'orders.view'] } as unknown as SessionUser;
const apply = (ids: string[], user: SessionUser = lead, now: Date = NOW) => applyAiDecisions({ user, companyId: 'c1', storeId: 's1', country: COUNTRY, now }, ids);
const suggestionFor = (orderId: string) => h.state.decisions.find((d) => d.orderId === orderId && d.status === 'SUGGESTED')!;

async function suggested() {
  await ask();
  h.calls.length = 0;
  sent = [];
}

describe('D — «نفّذ الاقتراح»', () => {
  it('hands the order over as the transfer door does, asks no model, and moves no confirmation status', async () => {
    await suggested();
    const row = suggestionFor('order-uuid-1');
    await expect(apply([row.id as string])).resolves.toEqual([{ id: row.id, ok: true, code: null, errorAr: null }]);
    expect(sent).toEqual([]);
    expect([...new Set(written())].sort()).toEqual(['aiDistributionDecision.updateMany', 'order.updateMany', 'orderActivity.create', 'orderClaimHistory.create']);
    const write = h.calls.find((c) => c.model === 'order' && c.method === 'updateMany')!.args as { where: Row; data: Row };
    // Guarded at the write: nobody's, still open, never shipping, the version she was judged on.
    expect(write.where).toMatchObject({ id: 'order-uuid-1', claimedById: null, shippingStatus: 'NOT_READY', version: 1 });
    expect(write.data).toMatchObject({ claimedById: row.agentId, currentOwnerId: row.agentId });
    for (const key of ['confirmationStatus', 'status', 'totalAmount', 'sellingPrice', 'discountAmount', 'discount', 'shippingStatus']) expect(Object.keys(write.data)).not.toContain(key);
    const history = h.calls.find((c) => c.model === 'orderClaimHistory')!.args as { data: Row };
    expect(history.data).toMatchObject({ action: 'TRANSFERRED', reason: AI_APPLY_REASON });
    expect(h.audit).toEqual([expect.objectContaining({ action: 'ORDER_AI_SUGGESTION_APPLIED', userId: 'lead-1', entityId: 'order-uuid-1' })]);
    expect(h.state.decisions.find((d) => d.id === row.id)).toMatchObject({ status: 'APPLIED', decidedById: 'lead-1' });
  });

  it('a second press does nothing', async () => {
    await suggested();
    const id = suggestionFor('order-uuid-1').id as string;
    await apply([id]);
    h.calls.length = 0;
    await expect(apply([id])).resolves.toMatchObject([{ ok: false, code: 'NOT_OPEN' }]);
    expect(written()).toEqual([]);
  });

  it('switched off since: refused, nothing written', async () => {
    await suggested();
    h.state.mode = 'RULES';
    await expect(apply([suggestionFor('order-uuid-1').id as string])).resolves.toMatchObject([{ ok: false, code: 'OFF' }]);
    expect(written()).toEqual([]);
  });

  it('somebody pulled the order since: retired, never taken from her', async () => {
    await suggested();
    const id = suggestionFor('order-uuid-1').id as string;
    h.state.orders.find((o) => o.id === 'order-uuid-1')!.claimedById = 'agent-uuid-2';
    await expect(apply([id])).resolves.toMatchObject([{ ok: false, code: 'NOT_IN_QUEUE' }]);
    expect(h.state.decisions.find((d) => d.id === id)).toMatchObject({ status: 'STALE', refusalCode: 'NOT_IN_QUEUE' });
    expect(written()).toEqual(['aiDistributionDecision.updateMany']);
  });

  it('the write loses the race: everything is rolled back and the suggestion still waits', async () => {
    await suggested();
    const id = suggestionFor('order-uuid-1').id as string;
    h.state.casWins = false;
    await expect(apply([id])).resolves.toMatchObject([{ ok: false, code: 'TAKEN' }]);
    expect(written()).toEqual([]);
    expect(h.state.decisions.find((d) => d.id === id)).toMatchObject({ status: 'SUGGESTED' });
    expect(h.audit).toEqual([]);
  });

  it('the limits are asked again: a hand that filled since refuses it', async () => {
    await suggested();
    const row = suggestionFor('order-uuid-1');
    h.state.load = { [row.agentId as string]: 3 };
    await expect(apply([row.id as string])).resolves.toMatchObject([{ ok: false, code: 'HAND_FULL' }]);
    expect(written()).toEqual(['aiDistributionDecision.updateMany']);
  });

  it('NEGATIVE: without «تحويل» on the order, nothing moves and the suggestion stays', async () => {
    await suggested();
    const row = suggestionFor('order-uuid-1');
    const viewer = { id: 'v1', name: 'x', keys: ['confirmation.supervise', 'orders.view'] } as unknown as SessionUser;
    await expect(apply([row.id as string], viewer)).resolves.toMatchObject([{ ok: false, code: 'NOT_YOURS_TO_MOVE' }]);
    expect(written()).toEqual([]);
  });

  it('NEGATIVE: who must pull does not hand herself one through a suggestion', async () => {
    await suggested();
    const row = suggestionFor('order-uuid-1');
    const herself = { id: row.agentId, name: 'هي', keys: ['confirmation.reassign', 'orders.view', 'confirmation.pull', 'confirmation.work'] } as unknown as SessionUser;
    await expect(apply([row.id as string], herself)).resolves.toMatchObject([{ ok: false, code: 'NOT_TO_HERSELF' }]);
    expect(written()).toEqual([]);
  });

  it('yesterday’s suggestion and one whose time has not come stay unapplied', async () => {
    await suggested();
    const row = suggestionFor('order-uuid-1');
    row.atMinute = 18 * 60;
    await expect(apply([row.id as string])).resolves.toMatchObject([{ ok: false, code: 'NOT_YET' }]);
    expect(written()).toEqual([]);
    row.atMinute = null;
    await expect(apply([row.id as string], lead, new Date(NOW.getTime() + 24 * 3_600_000))).resolves.toMatchObject([{ ok: false, code: 'EXPIRED' }]);
    expect(h.state.orders.every((o) => !o.claimedById)).toBe(true);
  });

  it('applies only the ids it was sent', async () => {
    await suggested();
    await apply([suggestionFor('order-uuid-2').id as string]);
    expect(h.state.orders.filter((o) => o.claimedById).map((o) => o.id)).toEqual(['order-uuid-2']);
  });
});

// ═══════════════════ E. nothing but a person reaches the hand-over ═══════════════════

const ROOT = path.join(process.cwd(), 'src');
const sources = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) out.push(full);
  }
  return out;
};
const rel = (f: string) => path.relative(process.cwd(), f).split(path.sep).join('/');
const importing = (what: RegExp) => sources(ROOT).filter((f) => what.test(readFileSync(f, 'utf8'))).map(rel).sort();

describe('E — the model path and the write path never meet', () => {
  it('only the apply door calls the hand-over: no job, no ask, no timer', () => {
    expect(importing(/\bapplyAiDecisions\s*\(/)).toEqual(['src/app/api/confirmation/ai-distribution/apply/route.ts', 'src/lib/confirmation-center/ai-apply.ts']);
  });

  it('the hand-over imports no model, and the file that asks the model imports no database', () => {
    const read = (f: string) => readFileSync(path.join(ROOT, 'lib/confirmation-center', f), 'utf8');
    expect(read('ai-apply.ts')).not.toMatch(/from '(\.\/ai-model|\.\/ai-suggest|\.\.\/ai-provider|\.\.\/ai)'/);
    expect(read('ai-model.ts')).not.toMatch(/from '\.\.\/db'|@\/lib\/db|\bdb\./);
    expect(read('ai-payload.ts')).not.toMatch(/from '\.\.\/db'|@\/lib\/db|\bdb\./);
    expect(read('ai-suggest.ts')).not.toMatch(/\bdb\.|from '\.\/ai-apply'/);
  });

  it('only the ask asks the distribution model', () => {
    expect(importing(/\baskDistributionModel\s*\(/)).toEqual(['src/lib/confirmation-center/ai-model.ts', 'src/lib/confirmation-center/ai-suggest.ts']);
  });

  it('no AI file reads the environment: the provider, model and key are the OMS’s own settings', () => {
    for (const f of sources(path.join(ROOT, 'lib/confirmation-center')).filter((f) => /ai-[a-z]+\.ts$/.test(f))) {
      expect(readFileSync(f, 'utf8'), rel(f)).not.toContain('process.env');
    }
  });
});
