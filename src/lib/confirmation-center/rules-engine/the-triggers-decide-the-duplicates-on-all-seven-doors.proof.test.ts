import { beforeEach, describe, expect, it, vi } from 'vitest';
import { carryAlerts } from './effects';
import { validateRule, type EngineDocument, type Rule } from './model';
import { ACTIONS, FIELDS, INTAKE_DOORS, fieldTriggers, type OrderFacts } from './registry';
import { momentOf } from './resolve';
import { evaluateTrigger } from './triggers';
import { ALERT_ONLY_DOORS, decideDuplicates, isDuplicatesRule } from './duplicates/decide';
import { DECISION_ACTION, handleIntakeDuplicates } from './duplicates/intake';
import { dryRunDuplicates } from './duplicates/yesterday';
import { containment, situationOf, type OrderShape } from './duplicates/shape';

const created: { audience: { userIds: string[] }; message: string }[] = [];
vi.mock('../../notification', () => ({
  createNotification: vi.fn(async (a: { audience: { userIds: string[] }; message: string }) => {
    created.push({ audience: a.audience, message: a.message });
    return a.audience.userIds.length;
  }),
}));
let inForce: EngineDocument;
vi.mock('./storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./storage')>()),
  readEngineNow: vi.fn(async () => ({ inForce, pending: null, unreadable: false })),
}));

/**
 * P4 — «المكرر» on all seven doors. Proof: the owner's rules «لما يدخل طلب» that speak of twins are read by `evaluateTrigger` (the one reader of every non-pull trigger) over the codes of the
 * situation (`situationOf`); the verdict makes a plan (`planOf`) that is a DECISION, not an act; the alerts are carried by `carryAlerts`; the ONE function every door calls does this after the order
 * is saved. No case is in the code: owner A's rules (below) and owner B's give two different answers for the same orders. The seven doors and the writer that really cancels are the other tests'.
 */

const NOW = Date.parse('2026-12-01T12:00:00Z');
const MOMENT = momentOf(new Date(NOW), 'UTC');
const ago = (minutes: number) => NOW - minutes * 60_000;
const always: Rule['when'] = { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } };
const FACTS: OrderFacts = { bucket: 'NEW', confirmationStatus: 'NEW', ageMinutes: 0, source: null, channelKind: null, productId: 'p1', offerId: null, cancelReason: null, regionId: null, attempts: 0, lastOutcome: null, promisedInMinutes: null, value: 10, currency: 'USD' };

const ord = (id: string, over: Partial<OrderShape> = {}): OrderShape => ({
  id, orderNumber: `#${id}`, createdAtMs: NOW, confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', claimedById: null, followUpAtMs: null,
  lines: [{ productId: 'p1', quantity: 1, variant: null }], price: 10, offerId: null, name: 'سامي الأحمد', address: 'دمشق المزة', ...over,
});
const lines = (...l: [string, number, (string | null)?][]) => l.map(([productId, quantity, variant]) => ({ productId, quantity, variant: variant ?? null }));

const C = (field: string, value: string | string[]) => ({ field: `intake.twin.${field}`, operator: Array.isArray(value) ? 'in' : 'is', value });
const rule = (id: string, over: Partial<Rule>): Rule => {
  const r: Rule = {
    id, nameAr: `قاعدة ${id}`, enabled: true, locked: false, blend: 'ADD', when: always, filters: null, then: [], limits: {}, end: null, oneOff: false,
    trigger: 'INTAKE', section: 'DUPLICATES', ...over,
  } as Rule;
  const checked = validateRule(r);
  if (!checked.ok) throw new Error(`fixture is invalid: ${checked.errorAr}`);
  return r;
};
const dup = (id: string, conds: ReturnType<typeof C>[], verdict: string, alert?: string) =>
  rule(id, { filters: conds.length ? { op: 'AND', items: conds } : null, then: [{ action: 'DUPLICATE', verdict }, ...(alert ? [{ action: 'ALERT', textAr: alert }] : [])] });
const tell = (id: string, conds: ReturnType<typeof C>[], text: string) => rule(id, { filters: { op: 'AND', items: conds }, then: [{ action: 'ALERT', textAr: text }] });
const docOf = (rules: Rule[]): EngineDocument => ({ version: 1, enabled: true, rules, plans: [], assignments: rules.map((r) => ({ id: `as-${r.id}`, ruleId: r.id, userIds: ['sup1'], roleIds: [] })) });

/** Owner A: the table of the brief, written as rules. */
const SAME = [C('lines', 'SAME'), C('identity', 'SAME')];
const OWNER_A = docOf([
  dup('a', [C('stage', 'OPEN'), ...SAME, C('variant', 'SAME'), C('offer', 'SAME')], 'KEEP_BEST_CANCEL_REST'),
  dup('b1', [C('stage', 'CONFIRMED'), C('quantity', 'NEW_NOT_LARGER'), C('identity', 'SAME')], 'CANCEL_NEW'),
  dup('b2', [C('stage', 'CONFIRMED'), C('quantity', 'NEW_LARGER'), C('identity', 'SAME')], 'ASK_RAISE_QTY'),
  dup('c', [C('stage', 'SHIPPED'), C('identity', 'SAME')], 'KEEP_NEW', 'عنده طلب مؤكد بالطريق'),
  dup('e', [C('stage', 'OPEN'), ...SAME, C('variant', 'DIFFERENT')], 'KEEP_ONE_CLEAR_VARIANT', 'الزبون اختار خيارين، اسأليه'),
  dup('f1', [C('stage', 'OPEN'), C('lines', ['NEW_INSIDE', 'NEW_CONTAINS']), C('identity', 'SAME')], 'CANCEL_CONTAINED'),
  tell('f2', [C('lines', 'PARTIAL')], 'طلبين بيتقاطعوا جزئياً'),
  dup('g', [C('stage', 'OPEN'), ...SAME, C('variant', 'SAME'), C('offer', 'DIFFERENT')], 'KEEP_OLDEST', 'السعر مختلف بين الطلبين'),
  tell('h', [C('identity', 'DIFFERENT')], 'نفس الرقم باسم أو عنوان مختلف'),
]);

const decide = (doc: EngineDocument, neo: OrderShape, twins: OrderShape[], door = 'PUBLIC_ORDER') =>
  decideDuplicates(doc, { door, neo, twins, order: FACTS, moment: MOMENT, peopleOfRoles: () => [] });

describe('the registry and the document door', () => {
  it('the twin fields and the two actions are WIRED with this proof, and a twin is asked only «لما يدخل طلب»', () => {
    const entries = [...FIELDS.filter((f) => f.key.startsWith('intake.twin.')), ...ACTIONS.filter((a) => a.key.startsWith('DUPLICATE'))];
    expect(entries.length).toBe(10);
    for (const e of entries) {
      expect(e.status, e.key).toBe('WIRED');
      expect(e.proof, e.key).toContain('the-triggers-decide-the-duplicates-on-all-seven-doors.proof.test.ts');
    }
    for (const f of FIELDS.filter((x) => x.key.startsWith('intake.twin.'))) expect(fieldTriggers(f)).toEqual(['INTAKE']);
  });

  it('a verdict is one the registry names, only «لما يدخل طلب» and only «يضيف»; the window is within its bounds and takes no verdict', () => {
    expect(validateRule(dup('v', [], 'CANCEL_NEW')).ok).toBe(true);
    expect(validateRule({ ...dup('v', [], 'CANCEL_NEW'), then: [{ action: 'DUPLICATE', verdict: 'NUKE' }] }).ok).toBe(false);
    expect(validateRule({ ...dup('v', [], 'CANCEL_NEW'), trigger: undefined, blend: 'REPLACE' }).ok).toBe(false);
    expect(validateRule({ ...dup('v', [], 'CANCEL_NEW'), blend: 'REPLACE' }).ok).toBe(false);
    expect(validateRule(rule('w', { then: [{ action: 'DUPLICATE_WINDOW', hours: 24 }] })).ok).toBe(true);
    expect(validateRule(rule('w', { then: [{ action: 'DUPLICATE_WINDOW' }] })).ok).toBe(true);
    expect(validateRule({ ...rule('w', { then: [{ action: 'ALERT', textAr: 'x' }] }), then: [{ action: 'DUPLICATE_WINDOW', hours: 0 }] }).ok).toBe(false);
    expect(validateRule({ ...rule('w', { then: [{ action: 'ALERT', textAr: 'x' }] }), then: [{ action: 'DUPLICATE_WINDOW', hours: 169 }] }).ok).toBe(false);
  });

  it('a pull rule cannot ask about a twin', () => {
    const asks = { ...rule('p', { then: [{ action: 'ALERT', textAr: 'x' }] }), trigger: undefined, section: undefined, then: [{ action: 'PULL', buckets: ['NEW'] }], filters: { op: 'AND' as const, items: [C('stage', 'OPEN')] } };
    expect(validateRule(asks as never).ok).toBe(false);
  });

  it('only a rule that holds a verdict, the window or asks about a twin is a duplicates rule', () => {
    expect(isDuplicatesRule(dup('a', [], 'CANCEL_NEW'))).toBe(true);
    expect(isDuplicatesRule(tell('t', [C('stage', 'OPEN')], 'x'))).toBe(true);
    expect(isDuplicatesRule(rule('plain', { then: [{ action: 'ALERT', textAr: 'x' }] }))).toBe(false);
  });
});

describe('the situation is codes: what the rule may ask', () => {
  it('reads the stage, the hand, the units, the variant, the offer, the products and who the customer is — and keeps no text', () => {
    const twin = ord('t', { confirmationStatus: 'CONFIRMED', claimedById: 'g1', lines: lines(['p1', 2, 'L']) });
    const facts = situationOf(ord('n', { lines: lines(['p1', 3, 'M']), price: 12 }), [twin]);
    expect(facts).toEqual({ stage: 'CONFIRMED', inHand: 'NO', quantity: 'NEW_LARGER', variant: 'DIFFERENT', offer: 'SAME', lines: 'SAME', identity: 'SAME', count: 1 });
    expect(JSON.stringify(facts)).not.toMatch(/سامي|دمشق/);
    expect(situationOf(ord('n'), [])).toBeNull();
  });

  it('products: the same set, one inside the other, or partial; a different name or address is «clearly different» only when no word is shared', () => {
    const two = ord('t', { lines: lines(['p1', 1], ['p2', 1]) });
    expect(containment(ord('n'), two)).toBe('NEW_INSIDE');
    expect(containment(two, ord('n'))).toBe('NEW_CONTAINS');
    expect(containment(ord('n', { lines: lines(['p1', 1], ['p3', 1]) }), two)).toBe('PARTIAL');
    expect(situationOf(ord('n'), [ord('t', { name: 'منى الخطيب' })])?.identity).toBe('DIFFERENT');
    expect(situationOf(ord('n'), [ord('t', { name: 'سامي' })])?.identity).toBe('SAME');
    expect(situationOf(ord('n', { name: '' }), [ord('t')])?.identity).toBe('SAME');
  });
});

describe('the table of the brief, from owner A’s rules', () => {
  it('a. none confirmed: the larger quantity stays, a tie goes to the oldest, the rest is cancelled', () => {
    const old = ord('old', { createdAtMs: ago(30) });
    const bigger = decide(OWNER_A, ord('n', { lines: lines(['p1', 3]) }), [old]);
    expect(bigger?.verdict).toBe('KEEP_BEST_CANCEL_REST');
    expect(bigger?.plan).toMatchObject({ keepId: 'n', cancelIds: ['old'] });
    const tie = decide(OWNER_A, ord('n'), [old]);
    expect(tie?.plan).toMatchObject({ keepId: 'old', cancelIds: ['n'] });
  });

  it('a. one in a girl’s hand: the kept order goes to her, a promised call-back moves, and an order she is ON is never cancelled — she is told', () => {
    const held = ord('held', { createdAtMs: ago(30), claimedById: 'g1', confirmationStatus: 'NEW', followUpAtMs: NOW + 3_600_000 });
    const handed = decide(OWNER_A, ord('n', { lines: lines(['p1', 3]) }), [held]);
    expect(handed?.plan).toMatchObject({ keepId: 'n', cancelIds: ['held'], handToUserId: 'g1', callbackFromIds: ['held'] });
    const onIt = decide(OWNER_A, ord('n', { lines: lines(['p1', 3]) }), [{ ...held, confirmationStatus: 'IN_PROGRESS' }]);
    expect(onIt?.plan).toMatchObject({ keepId: 'n', cancelIds: [], tellUserIds: ['g1'] });
  });

  it('b. earlier confirmed, not shipped: a new order that is not larger is cancelled; a larger one cancels nothing and asks the girl who confirmed', () => {
    const confirmed = ord('c', { createdAtMs: ago(60), confirmationStatus: 'CONFIRMED', claimedById: 'g2' });
    expect(decide(OWNER_A, ord('n'), [confirmed])?.plan).toMatchObject({ verdict: 'CANCEL_NEW', keepId: 'c', cancelIds: ['n'] });
    const more = decide(OWNER_A, ord('n', { lines: lines(['p1', 4]) }), [confirmed]);
    expect(more?.plan).toMatchObject({ verdict: 'ASK_RAISE_QTY', keepId: 'c', cancelIds: [], askUserId: 'g2' });
  });

  it('c. earlier shipped, not delivered: the new one is kept, the alert is the owner’s text, the follow-up team is to be told', () => {
    const d = decide(OWNER_A, ord('n'), [ord('s', { createdAtMs: ago(600), confirmationStatus: 'CONFIRMED', shippingStatus: 'SHIPPED' })]);
    expect(d?.plan).toMatchObject({ verdict: 'KEEP_NEW', keepId: 'n', cancelIds: [], notifyFollowUp: true });
    expect(d?.alerts).toEqual([{ text: 'عنده طلب مؤكد بالطريق', userIds: ['sup1'] }]);
  });

  it('e. same product, a different variant: one stays with its variant cleared, the girl is told to ask', () => {
    const d = decide(OWNER_A, ord('n', { lines: lines(['p1', 1, 'M']) }), [ord('t', { createdAtMs: ago(10), lines: lines(['p1', 1, 'L']) })]);
    expect(d?.plan).toMatchObject({ verdict: 'KEEP_ONE_CLEAR_VARIANT', keepId: 't', cancelIds: ['n'], clearVariantOf: 't' });
    expect(d?.alerts.map((a) => a.text)).toEqual(['الزبون اختار خيارين، اسأليه']);
  });

  it('f. one order fully containing the other cancels the contained one; a partial overlap only alerts', () => {
    const big = ord('big', { createdAtMs: ago(20), lines: lines(['p1', 1], ['p2', 1]) });
    expect(decide(OWNER_A, ord('n'), [big])?.plan).toMatchObject({ verdict: 'CANCEL_CONTAINED', keepId: 'big', cancelIds: ['n'] });
    const inside = ord('small', { createdAtMs: ago(20) });
    expect(decide(OWNER_A, ord('n', { lines: lines(['p1', 1], ['p2', 1]) }), [inside])?.plan).toMatchObject({ keepId: 'n', cancelIds: ['small'] });
    const partial = decide(OWNER_A, ord('n', { lines: lines(['p1', 1], ['p3', 1]) }), [big]);
    expect(partial?.verdict).toBeNull();
    expect(partial?.plan).toBeNull();
    expect(partial?.alerts.map((a) => a.text)).toEqual(['طلبين بيتقاطعوا جزئياً']);
  });

  it('g. the same units at a different price or offer: the oldest stays and the alert says the price differs', () => {
    const d = decide(OWNER_A, ord('n', { price: 14 }), [ord('t', { createdAtMs: ago(10) })]);
    expect(d?.plan).toMatchObject({ verdict: 'KEEP_OLDEST', keepId: 't', cancelIds: ['n'] });
    expect(d?.alerts.map((a) => a.text)).toEqual(['السعر مختلف بين الطلبين']);
  });

  it('h. the same phone with a clearly different name or address: an alert only, no verdict, no plan', () => {
    const d = decide(OWNER_A, ord('n'), [ord('t', { createdAtMs: ago(10), address: 'حلب الشهباء' })]);
    expect(d?.verdict).toBeNull();
    expect(d?.plan).toBeNull();
    expect(d?.alerts.map((a) => a.text)).toEqual(['نفس الرقم باسم أو عنوان مختلف']);
  });

  it('no twin, or no rule that fits: no decision at all', () => {
    expect(decide(OWNER_A, ord('n'), [])).toBeNull();
    expect(decide(docOf([]), ord('n'), [ord('t')])).toBeNull();
    expect(decide({ ...OWNER_A, enabled: false }, ord('n'), [ord('t')])).toBeNull();
  });
});

describe('another owner, the same code: the rules are the only difference', () => {
  const OWNER_B = docOf([dup('keep-first', [C('stage', 'OPEN')], 'KEEP_OLDEST'), dup('shipped', [C('stage', 'SHIPPED')], 'CANCEL_NEW')]);
  const old = ord('old', { createdAtMs: ago(30) });
  const neo = ord('n', { lines: lines(['p1', 3]) });
  it('the same two orders get the larger kept under A and the oldest kept under B', () => {
    expect(decide(OWNER_A, neo, [old])?.plan?.keepId).toBe('n');
    expect(decide(OWNER_B, neo, [old])?.plan?.keepId).toBe('old');
  });
  it('the same shipped twin: A keeps the new order and alerts, B cancels it', () => {
    const shipped = ord('s', { createdAtMs: ago(600), confirmationStatus: 'CONFIRMED', shippingStatus: 'SHIPPED' });
    expect(decide(OWNER_A, ord('n'), [shipped])?.plan?.cancelIds).toEqual([]);
    expect(decide(OWNER_B, ord('n'), [shipped])?.plan?.cancelIds).toEqual(['n']);
  });
  it('the strongest rule has the last word, and the order the rules were written in changes nothing', () => {
    const [a, b] = [dup('z-cancel', [C('stage', 'OPEN')], 'CANCEL_NEW'), dup('a-keep', [C('stage', 'OPEN'), C('lines', 'SAME')], 'KEEP_OLDEST')];
    const one = decide(docOf([a, b]), ord('n'), [old]);
    const two = decide(docOf([b, a]), ord('n'), [old]);
    expect(one?.verdict).toBe('KEEP_OLDEST');
    expect(two).toEqual(one);
  });
});

describe('«لما يدخل طلب» is read by the one reader, and the alerts are carried once per person per text', () => {
  beforeEach(() => created.splice(0));
  it('the decision’s alerts are the outcomes of `evaluateTrigger`, and `carryAlerts` tells each person once', async () => {
    const twin = situationOf(ord('n'), [ord('t', { address: 'حلب الشهباء' })])!;
    const { outcomes } = evaluateTrigger(OWNER_A, 'INTAKE', { facts: { intake: { door: 'TELEGRAM', twin }, order: FACTS }, moment: MOMENT });
    expect(outcomes.map((o) => o.ruleId)).toEqual(['h']);
    const seen: string[] = [];
    const tx = { notification: { findMany: async () => seen.map((message) => ({ message, userId: 'sup1' })) } };
    const told = await carryAlerts(tx, { companyId: 'c1', storeId: 's1', dayStart: new Date(NOW) }, [{ text: 'نفس الرقم باسم أو عنوان مختلف', userIds: ['sup1'] }]);
    expect(told).toBe(1);
    expect(created.map((c) => c.audience.userIds)).toEqual([['sup1']]);
  });
});

describe('the file import is the seventh door and it is alert only', () => {
  it('names its reason, and the same facts that give a plan elsewhere give one that cannot be carried out here', () => {
    expect(Object.keys(ALERT_ONLY_DOORS)).toEqual(['FILE_IMPORT']);
    expect(INTAKE_DOORS).toContain('FILE_IMPORT');
    const twin = ord('t', { createdAtMs: ago(10) });
    const elsewhere = decide(OWNER_A, ord('n'), [twin], 'PUBLIC_ORDER');
    const imported = decide(OWNER_A, ord('n'), [twin], 'FILE_IMPORT');
    expect(elsewhere?.executable).toBe(true);
    expect(imported?.executable).toBe(false);
    expect(imported?.plan).toEqual(elsewhere?.plan);
  });
});

describe('the one function every door calls', () => {
  beforeEach(() => created.splice(0));
  /** What a live door hands over for the advisory flag, as it always did. */
  const live = { customerId: 'cu1', productIds: ['p1'], at: new Date(NOW) };

  const row = (id: string, over: Record<string, unknown> = {}) => ({
    id, companyId: 'c1', orderNumber: `N-${id}`, createdAt: new Date(NOW), confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', claimedById: null, nextFollowUpAt: null,
    quantity: 1, productId: 'p1', totalAmount: 10, offerId: null, deliveryAddress: null, replacesOrderId: null, source: 'web', regionId: null, currency: 'USD', storeId: 's1', customerId: 'cu1',
    customer: { fullName: 'سامي الأحمد', address: 'دمشق المزة' }, items: [{ productId: 'p1', quantity: 1, variantSummary: null }], country: { timezone: 'Asia/Amman' }, ...over,
  });
  function client(neo: ReturnType<typeof row> | null, twins: ReturnType<typeof row>[]) {
    const seen = { twinWhere: [] as Record<string, unknown>[], activities: [] as Record<string, unknown>[], advisory: 0 };
    const c = {
      order: {
        findFirst: async () => neo,
        findMany: async (args: { select: Record<string, unknown>; where: Record<string, unknown> }) => {
          if (args.select.customer) {
            seen.twinWhere.push(args.where);
            return twins;
          }
          seen.advisory++;
          return [];
        },
      },
      orderActivity: { create: async ({ data }: { data: Record<string, unknown> }) => void seen.activities.push(data) },
      confirmationJobRoleMember: { findMany: async () => [] },
      notification: { findMany: async () => [] },
    };
    return { c: c as never, seen };
  }

  it('reads the twins of the same customer in the store-day, writes the decision on the new order’s history, and carries the alert', async () => {
    inForce = OWNER_A;
    const { c, seen } = client(row('n', { address: 'دمشق المزة' }), [row('t', { createdAt: new Date(NOW - 600_000), deliveryAddress: 'حلب الشهباء' })]);
    const d = await handleIntakeDuplicates(c, { door: 'MANUAL_FORM', companyId: 'c1', orderId: 'n', ...live, userId: 'u1' });
    expect(d?.alerts.map((a) => a.text)).toEqual(['نفس الرقم باسم أو عنوان مختلف']);
    expect(seen.twinWhere[0]).toMatchObject({ customerId: 'cu1', companyId: 'c1', replacesOrderId: null, id: { not: 'n' } });
    // the store-day of 2026-12-01 12:00Z in Asia/Amman (UTC+3) starts at 2026-11-30T21:00Z
    expect((seen.twinWhere[0].createdAt as { gte: Date }).gte.toISOString()).toBe('2026-11-30T21:00:00.000Z');
    expect(seen.activities).toHaveLength(1);
    expect(seen.activities[0].action).toBe(DECISION_ACTION);
    expect(String(seen.activities[0].metadata)).not.toMatch(/سامي|دمشق|حلب/);
    expect(created.map((x) => x.message)).toEqual(['نفس الرقم باسم أو عنوان مختلف']);
    expect(seen.advisory).toBe(1);
  });

  it('a customer the owner marked «جملة» (P7b) is decided about nowhere: no twin read, no decision row, no alert — while an unmarked one with the same orders is decided', async () => {
    inForce = OWNER_A;
    const twins = [row('t', { createdAt: new Date(NOW - 600_000), deliveryAddress: 'حلب الشهباء' })];
    const wholesale = client(row('n', { customer: { fullName: 'سامي الأحمد', address: 'دمشق المزة', duplicatesExemptAt: new Date(NOW - 86_400_000) } }), twins);
    expect(await handleIntakeDuplicates(wholesale.c, { door: 'MANUAL_FORM', companyId: 'c1', orderId: 'n', ...live })).toBeNull();
    expect(wholesale.seen.twinWhere).toHaveLength(0);
    expect(wholesale.seen.activities).toHaveLength(0);
    expect(created).toHaveLength(0);
    const ordinary = client(row('n', { customer: { fullName: 'سامي الأحمد', address: 'دمشق المزة', duplicatesExemptAt: null } }), twins);
    expect(await handleIntakeDuplicates(ordinary.c, { door: 'MANUAL_FORM', companyId: 'c1', orderId: 'n', ...live })).not.toBeNull();
    expect(ordinary.seen.activities).toHaveLength(1);
  });

  it('the owner’s window replaces the store-day', async () => {
    inForce = docOf([rule('w', { then: [{ action: 'DUPLICATE_WINDOW', hours: 24 }] }), dup('d', [C('stage', 'OPEN')], 'KEEP_OLDEST')]);
    const { c, seen } = client(row('n'), [row('t', { createdAt: new Date(NOW - 600_000) })]);
    await handleIntakeDuplicates(c, { door: 'API_V1', companyId: 'c1', orderId: 'n', ...live });
    expect((seen.twinWhere[0].createdAt as { gte: Date }).gte.getTime()).toBe(NOW - 24 * 3_600_000);
  });

  it('the file import writes no advisory flag; a replacement is not looked at; no rule means no twin query', async () => {
    inForce = OWNER_A;
    const imp = client(row('n'), [row('t')]);
    await handleIntakeDuplicates(imp.c, { door: 'FILE_IMPORT', companyId: 'c1', orderId: 'n' });
    expect(imp.seen.advisory).toBe(0);
    expect(imp.seen.activities).toHaveLength(1);
    expect(JSON.parse(String(imp.seen.activities[0].metadata)).executable).toBe(false);
    const rep = client(row('n', { replacesOrderId: 'x' }), [row('t')]);
    expect(await handleIntakeDuplicates(rep.c, { door: 'MANUAL_FORM', companyId: 'c1', orderId: 'n', ...live })).toBeNull();
    expect(rep.seen.twinWhere).toHaveLength(0);
    inForce = docOf([]);
    const none = client(row('n'), [row('t')]);
    expect(await handleIntakeDuplicates(none.c, { door: 'MANUAL_FORM', companyId: 'c1', orderId: 'n', ...live })).toBeNull();
    expect(none.seen.twinWhere).toHaveLength(0);
    expect(none.seen.advisory).toBe(1);
  });

  it('what is not a twin is left out by the query: a refused order, a delivered or returned one, a replacement', async () => {
    inForce = OWNER_A;
    const { c, seen } = client(row('n'), []);
    await handleIntakeDuplicates(c, { door: 'TELEGRAM', companyId: 'c1', orderId: 'n', ...live });
    const where = seen.twinWhere[0] as { confirmationStatus: { notIn: string[] }; shippingStatus: { notIn: string[] } };
    expect(where.confirmationStatus.notIn).toEqual(expect.arrayContaining(['REJECTED', 'CANCELLED']));
    expect(where.shippingStatus.notIn).toEqual(expect.arrayContaining(['DELIVERED', 'RETURNED']));
  });

  it('never throws: a database that fails is told in one line and the door goes on', async () => {
    inForce = OWNER_A;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { order: { findFirst: async () => { throw new Error('boom'); } } } as never;
    await expect(handleIntakeDuplicates(broken, { door: 'PUBLIC_ORDER', companyId: 'c1', orderId: 'n' })).resolves.toBeNull();
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});

describe('«جرّب على أمس» for the duplicates', () => {
  const day = { startMs: NOW - 12 * 3_600_000, endMs: NOW + 12 * 3_600_000 };
  const dry = (o: OrderShape, customerId = 'cu1') => ({ shape: o, facts: FACTS, customerId, productIds: o.lines.map((l) => l.productId) });
  const orders = [dry(ord('1', { createdAtMs: ago(300) })), dry(ord('2', { createdAtMs: ago(200) })), dry(ord('3', { createdAtMs: ago(100), lines: lines(['p1', 3]) })), dry(ord('x', { createdAtMs: ago(50) }), 'other')];
  const keepBest = OWNER_A;
  const keepFirst = docOf([dup('first', [C('stage', 'OPEN')], 'KEEP_OLDEST')]);

  it('a customer marked «جملة» (P7b) is left out of the dry run too, as the live door leaves him out', () => {
    const wholesale = orders.map((o) => ({ ...o, exempt: o.customerId === 'cu1' }));
    const r = dryRunDuplicates(keepBest, keepFirst, wholesale, day, 'UTC');
    expect(r.a.withTwins).toBe(0);
    expect(r.a.wouldCancel).toBe(0);
    expect(r.b.wouldCancel).toBe(0);
  });

  it('counts what each document would have decided, and an order a plan cancelled is no twin for the next', () => {
    const r = dryRunDuplicates(keepBest, keepFirst, orders, day, 'UTC');
    expect(r.orders).toBe(4);
    expect(r.a.withTwins).toBe(2);
    expect(r.a.wouldCancel).toBe(2);
    expect(r.b.wouldCancel).toBe(2);
    // the same number of orders cancelled, but not the same ones: the verdicts differ, and the answer says so
    expect(r.differs).toBe(true);
    expect(r.a.byVerdict).toEqual({ KEEP_BEST_CANCEL_REST: 2 });
    expect(r.b.byVerdict).toEqual({ KEEP_OLDEST: 2 });
    expect(dryRunDuplicates(keepFirst, keepFirst, orders, day, 'UTC').differs).toBe(false);
  });

  it('says honestly when two documents differ, and writes nothing and names no order', () => {
    const only = docOf([dup('first', [C('stage', 'OPEN')], 'CANCEL_NEW')]);
    const r = dryRunDuplicates(only, docOf([]), orders, day, 'UTC');
    expect(r.differs).toBe(true);
    expect(r.b.decided).toBe(0);
    expect(JSON.stringify(r)).not.toMatch(/#[0-9x]|سامي|دمشق/);
    expect(r.sentenceAr).toMatch(/بالتعديل 0/);
  });

  it('a window longer than the day reaches the evening before', () => {
    const early = [dry(ord('1', { createdAtMs: NOW - 30 * 3_600_000 })), dry(ord('2', { createdAtMs: NOW - 3_600_000 }))];
    const wide = docOf([rule('w', { then: [{ action: 'DUPLICATE_WINDOW', hours: 48 }] }), dup('d', [C('stage', 'OPEN')], 'KEEP_OLDEST')]);
    expect(dryRunDuplicates(wide, keepFirst, early, day, 'UTC').a.withTwins).toBe(1);
    expect(dryRunDuplicates(wide, keepFirst, early, day, 'UTC').b.withTwins).toBe(0);
  });
});
