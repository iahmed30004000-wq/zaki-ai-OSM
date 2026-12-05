import type { Rule } from './model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE OWNER'S PATTERNS AS DATA (RE6). Every row is a case the owner could invent, written ONLY as data: the rules, the desk, the clock and what must happen. One runner
 * (`the-pattern-gate.test.ts`) reads the table and, for each row, asserts what the row says — there is no code per case:
 *   · `refused` — the editor's door REFUSES it, with this Arabic sentence (rows that have it deal nothing);
 *   · otherwise the door ACCEPTS it, and the REAL pull (`POST /api/confirmation/pull`, injected clock, memory db) deals the orders of `steps` in order;
 *   · `judge` — what the conflict checker says about the rules («ok» / «warn» / «block», a part of its Arabic sentence);
 *   · `says` — what «افحص موظفة» and the card say about the rule, in plain Arabic.
 * No customer exists in a row: orders are ids, ages and a source.
 * ═══════════════════════════════════════════════════════════════════════
 */

export type OrderKind = 'NEW' | 'RETRY' | 'DEFERRED';
export interface OrderSeed {
  id: string;
  kind: OrderKind;
  /** Minutes old when the case starts. */
  ageMin: number;
  source?: string;
}

export type CaseStep = { pull: string; expect: string | null } | { advance: number } | { goto: [hour: number, minute: number, day: number] };

export type Judge = { level: 'ok' | 'warn' | 'block'; says?: string };

export interface PatternCase {
  id: string;
  titleAr: string;
  agents: readonly string[];
  /** Who takes the rules; default: every agent. */
  assigned?: readonly string[];
  orders: readonly OrderSeed[];
  rules: readonly (Partial<Rule> & Pick<Rule, 'id' | 'then'>)[];
  steps: readonly CaseStep[];
  /** The engine's switch; default on. */
  engine?: boolean;
  refused?: string;
  judge?: Judge;
  says?: string;
}

// ───────────────────────── words of the table (data constructors only) ─────────────────────────

type Bucket = 'NEW' | 'DEFERRED_DUE' | 'NO_ANSWER_DUE';
type Sel = { op: 'AND'; items: { field: string; operator: string; value: string | number }[] };
type Length = { kind: 'ORDERS' | 'MINUTES' | 'CYCLE'; n: number } | { kind: 'UNTIL'; until: Sel } | { kind: 'EVENT'; event: string };
type Node = { bucket?: Bucket; filter?: Sel; length: Length } | { steps: Node[]; times: number; filter?: Sel };

const orders = (n: number): Length => ({ kind: 'ORDERS', n });
const minutes = (n: number): Length => ({ kind: 'MINUTES', n });
const everyMinutes = (n: number): Length => ({ kind: 'CYCLE', n });
const when = (field: string, operator: string, value: string | number): Sel => ({ op: 'AND', items: [{ field, operator, value }] });
const leaf = (bucket: Bucket | undefined, length: Length, filter?: Sel): Node => ({ ...(bucket && { bucket }), ...(filter && { filter }), length });
const group = (times: number, steps: Node[], filter?: Sel): Node => ({ steps, times, ...(filter && { filter }) });
const pattern = (steps: Node[], times?: number) => ({ action: 'PATTERN', pattern: { steps, ...(times !== undefined && { times }) } });
const NEW: Bucket = 'NEW';
const RETRY: Bucket = 'NO_ANSWER_DUE';
const DEFERRED: Bucket = 'DEFERRED_DUE';

/** `N1 N2 -` → one pull per word of `agent`, `-` meaning nothing to deal. */
const pulls = (agent: string, words: string): CaseStep[] => words.split(' ').map((w) => ({ pull: agent, expect: w === '-' ? null : w }));
const desk = (news: number, retries: number, deferred = 0): OrderSeed[] => [
  ...Array.from({ length: news }, (_, i): OrderSeed => ({ id: `N${i + 1}`, kind: 'NEW', ageMin: 900 - i })),
  ...Array.from({ length: retries }, (_, i): OrderSeed => ({ id: `R${i + 1}`, kind: 'RETRY', ageMin: 1300 - i })),
  ...Array.from({ length: deferred }, (_, i): OrderSeed => ({ id: `D${i + 1}`, kind: 'DEFERRED', ageMin: 400 - i })),
];
const A1 = ['a1'] as const;
const TWO = ['a1', 'a2'] as const;
const SAVED = '2026-12-01';

export const PATTERN_CASES: readonly PatternCase[] = [
  // ── the owner's own sentences ──
  { id: 'mix-4-then-1', titleAr: 'كل 4 جديد وبعدها واحد لا رد', agents: A1, orders: desk(8, 4, 2), rules: [{ id: 'p', then: [pattern([leaf(NEW, orders(4)), leaf(RETRY, orders(1))])] }],
    steps: pulls('a1', 'N1 N2 N3 N4 R1 N5 N6 N7 N8 R2 R3 R4 D1 D2 -') },
  { id: 'mix-older-than', titleAr: 'كل 2 جديد وبعدها واحد لا رد أقدم من 3000 دقيقة', agents: A1,
    orders: [...desk(5, 0), { id: 'Rold', kind: 'RETRY', ageMin: 5000 }, { id: 'Ryoung', kind: 'RETRY', ageMin: 1300 }],
    rules: [{ id: 'p', then: [pattern([leaf(NEW, orders(2)), leaf(RETRY, orders(1), when('order.age', 'olderThan', 3000))])] }],
    steps: pulls('a1', 'N1 N2 Rold N3 N4 N5 -') },
  { id: 'rhythm-every-2h-pull-3', titleAr: 'كل ساعتين اسحب 3 لا رد (والباقي عادي)', agents: A1, orders: desk(6, 4), rules: [{ id: 'p', savedOn: SAVED, then: [pattern([leaf(RETRY, orders(3)), leaf(undefined, everyMinutes(120))])] }],
    steps: [...pulls('a1', 'R1 R2 R3 N1 N2'), { advance: 125 }, ...pulls('a1', 'R4 N3')] },
  { id: 'rhythm-hour-on-no-answer', titleAr: 'كل ساعتين عبير تشتغل ساعة على لا رد', agents: A1, orders: desk(6, 6), rules: [{ id: 'p', savedOn: SAVED, then: [pattern([leaf(RETRY, minutes(60)), leaf(NEW, minutes(60))])] }],
    steps: [...pulls('a1', 'R1 R2'), { advance: 61 }, ...pulls('a1', 'N1 N2'), { advance: 60 }, ...pulls('a1', 'R3')] },
  // ── nesting, repeats, until, events ──
  { id: 'nested-group', titleAr: 'مرتين (جديد ولا رد) وبعدها مؤجّل', agents: A1, orders: desk(5, 4, 2), rules: [{ id: 'p', then: [pattern([group(2, [leaf(NEW, orders(1)), leaf(RETRY, orders(1))]), leaf(DEFERRED, orders(1))])] }],
    steps: pulls('a1', 'N1 R1 N2 R2 D1 N3 R3 N4 R4 D2 N5') },
  { id: 'repeat-twice-then-base', titleAr: 'النمط مرتين بس وبعدها الأساس', agents: A1, orders: desk(6, 4), rules: [{ id: 'p', then: [pattern([leaf(NEW, orders(1)), leaf(RETRY, orders(1))], 2)] }],
    steps: pulls('a1', 'N1 R1 N2 R2 N3 N4') },
  { id: 'until-condition', titleAr: 'جديد لحد ما تخلّص 2 اليوم وبعدها لا رد', agents: A1, orders: desk(4, 3), rules: [{ id: 'p', then: [pattern([leaf(NEW, { kind: 'UNTIL', until: when('agent.doneToday.NEW', 'gte', 2) }), leaf(RETRY, orders(1))])] }],
    steps: pulls('a1', 'N1 N2 R1 R2 R3 N3 N4') },
  { id: 'until-event-new-empty', titleAr: 'جديد لحد ما يفضى وبعدها لا رد', agents: A1, orders: desk(3, 2), rules: [{ id: 'p', then: [pattern([leaf(NEW, { kind: 'EVENT', event: 'NEW_EMPTY' }), leaf(RETRY, orders(1))])] }],
    steps: pulls('a1', 'N1 N2 N3 R1 R2 -') },
  { id: 'until-clock-hour', titleAr: 'لا رد لحد الساعة 12 وبعدها جديد', agents: A1, orders: desk(4, 2), rules: [{ id: 'p', then: [pattern([leaf(RETRY, { kind: 'UNTIL', until: when('time.hour', 'gte', 12) }), leaf(NEW, orders(1))])] }],
    steps: [...pulls('a1', 'R1 R2'), { advance: 125 }, ...pulls('a1', 'N1 N2')] },
  // ── who it runs for ──
  { id: 'one-girl-only', titleAr: 'النمط لموظفة وحدة، التانية على الأساس', agents: TWO, assigned: ['a1'], orders: desk(6, 3), rules: [{ id: 'p', then: [pattern([leaf(RETRY, orders(1)), leaf(NEW, orders(1))])] }],
    steps: [{ pull: 'a1', expect: 'R1' }, { pull: 'a2', expect: 'N1' }, { pull: 'a1', expect: 'N2' }, { pull: 'a2', expect: 'N3' }, { pull: 'a1', expect: 'R2' }] },
  { id: 'everyone-each-counts-her-own', titleAr: 'لكل وحدة موقعها بالنمط', agents: TWO, orders: desk(6, 3), rules: [{ id: 'p', then: [pattern([leaf(NEW, orders(2)), leaf(RETRY, orders(1))])] }],
    steps: [{ pull: 'a1', expect: 'N1' }, { pull: 'a2', expect: 'N2' }, { pull: 'a1', expect: 'N3' }, { pull: 'a2', expect: 'N4' }, { pull: 'a1', expect: 'R1' }, { pull: 'a2', expect: 'R2' }] },
  // ── windows, days ──
  { id: 'inside-a-schedule-window', titleAr: 'النمط بين 10 و11 بس', agents: A1, orders: desk(5, 3), rules: [{ id: 'p', when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [], window: { from: '10:00', to: '11:00' } } }, then: [pattern([leaf(RETRY, orders(1)), leaf(NEW, orders(1))])] }],
    steps: [...pulls('a1', 'R1 N1'), { advance: 90 }, ...pulls('a1', 'N2 N3')] },
  { id: 'clock-two-days', titleAr: 'ساعة لا رد وساعة جديد على يومين', agents: A1, orders: desk(6, 6), rules: [{ id: 'p', savedOn: SAVED, then: [pattern([leaf(RETRY, minutes(60)), leaf(NEW, minutes(60))])] }],
    steps: [{ pull: 'a1', expect: 'R1' }, { goto: [11, 0, 2] }, { pull: 'a1', expect: 'N1' }, { goto: [12, 30, 2] }, { pull: 'a1', expect: 'R2' }] },
  { id: 'counted-pattern-restarts-each-day', titleAr: 'النمط بالعدد بيبدأ من جديد كل يوم', agents: A1, orders: desk(6, 3), rules: [{ id: 'p', then: [pattern([leaf(NEW, orders(2)), leaf(RETRY, orders(1))])] }],
    steps: [...pulls('a1', 'N1 N2 R1'), { goto: [9, 0, 2] }, ...pulls('a1', 'N3 N4 R2')] },
  // ── blends with the rest of the engine ──
  { id: 'quota-closes-a-basket', titleAr: 'حصة جديد 3 باليوم مع النمط', agents: A1, orders: desk(6, 3, 2), rules: [
      { id: 'p', then: [pattern([leaf(NEW, orders(2)), leaf(RETRY, orders(1))])] },
      { id: 'q', then: [{ action: 'QUOTA', bucket: 'NEW', per: 'DAY', limit: 3 }] },
    ], steps: pulls('a1', 'N1 N2 R1 N3 R2 R3 D1 D2 -') },
  { id: 'two-patterns-the-strongest-wins', titleAr: 'نمطين: الأقوى (الأصغر رقماً) بيغلب', agents: A1, orders: desk(4, 3), rules: [
      { id: 'a', then: [pattern([leaf(RETRY, orders(1)), leaf(NEW, orders(1))])] },
      { id: 'b', then: [pattern([leaf(NEW, orders(1)), leaf(RETRY, orders(1))])] },
    ], steps: pulls('a1', 'R1 N1 R2 N2'),
    judge: { level: 'warn', says: 'نمطين' } },
  { id: 'a-stronger-pull-replaces-the-pattern', titleAr: 'قاعدة سحب أقوى بتشيل النمط', agents: A1, orders: desk(4, 3), rules: [
      { id: 'a', then: [{ action: 'PULL', buckets: [RETRY] }] },
      { id: 'b', then: [pattern([leaf(NEW, orders(1)), leaf(RETRY, orders(1))])] },
    ], steps: pulls('a1', 'R1 R2 R3 -') },
  { id: 'a-weaker-pull-names-the-baskets', titleAr: 'النمط الأقوى بيرتّب سلال القاعدة الأضعف', agents: A1, orders: desk(4, 3, 2), rules: [
      { id: 'a', then: [pattern([leaf(NEW, orders(1)), leaf(RETRY, orders(1))])] },
      { id: 'c', then: [{ action: 'PULL', buckets: [NEW, RETRY] }] },
    ], steps: pulls('a1', 'N1 R1 N2 R2 N3 R3 N4 -') },
  { id: 'restrict-removes-a-named-basket', titleAr: 'التقييد بيشيل سلة من النمط', agents: A1, orders: desk(4, 3), rules: [
      { id: 'a', then: [pattern([leaf(NEW, orders(1)), leaf(RETRY, orders(1))])] },
      { id: 'c', blend: 'RESTRICT', then: [{ action: 'PULL', buckets: [NEW] }] },
    ], steps: pulls('a1', 'N1 N2 N3 N4 -') },
  // ── filters of every kind inside a step ──
  { id: 'group-filter-on-the-source', titleAr: 'مرتين من مصدر معيّن وبعدها أي جديد', agents: A1,
    orders: [{ id: 'N1', kind: 'NEW', ageMin: 900, source: 'A' }, { id: 'N2', kind: 'NEW', ageMin: 899, source: 'B' }, { id: 'N3', kind: 'NEW', ageMin: 898, source: 'A' }, { id: 'N4', kind: 'NEW', ageMin: 897, source: 'B' }],
    rules: [{ id: 'p', then: [pattern([group(2, [leaf(NEW, orders(1))], when('order.source', 'is', 'B')), leaf(NEW, orders(1))])] }],
    steps: pulls('a1', 'N2 N4 N1 N3 -') },
  { id: 'gate-on-her-counter', titleAr: 'لا رد بس بعد ما تسحب 2 جديد', agents: A1, orders: desk(6, 4), rules: [{ id: 'p', then: [pattern([leaf(RETRY, orders(1), when('agent.doneToday.NEW', 'gte', 2)), leaf(NEW, orders(1))])] }],
    steps: pulls('a1', 'N1 N2 R1 N3 R2 N4 R3 N5') },
  { id: 'gate-on-minutes-since-her-pull', titleAr: 'لا رد بس بعد 5 دقايق من آخر جديد', agents: A1, orders: desk(6, 3), rules: [{ id: 'p', then: [pattern([leaf(RETRY, orders(1), when('agent.minutesSincePull.NEW', 'gte', 5)), leaf(NEW, orders(1))])] }],
    steps: [...pulls('a1', 'N1 N2'), { advance: 6 }, ...pulls('a1', 'R1 N3 N4')] },
  { id: 'a-gate-that-never-opens', titleAr: 'خطوة بوابتها ما بتفتح أبداً (بيرجع للأساس)', agents: A1, orders: desk(4, 3), rules: [{ id: 'p', then: [pattern([leaf(RETRY, orders(1), when('time.hour', 'gte', 23))])] }],
    steps: pulls('a1', 'N1 N2'),
    judge: { level: 'warn', says: 'ما رح' } },
  // ── limits that must hold ──
  { id: 'deep-nesting-three-levels', titleAr: 'تعشيش 3 مستويات مقبول', agents: A1, orders: desk(6, 0), rules: [{ id: 'p', then: [pattern([group(2, [group(2, [leaf(NEW, orders(1))])])])] }],
    steps: pulls('a1', 'N1 N2 N3') },
  { id: 'the-switch-off-is-todays-pull', titleAr: 'القاعدة مطفية = سحب اليوم', agents: A1, orders: desk(4, 3), rules: [{ id: 'p', enabled: false, then: [pattern([leaf(RETRY, orders(1)), leaf(NEW, orders(1))])] }],
    steps: pulls('a1', 'N1 N2') },
  { id: 'the-engine-off-is-todays-pull', titleAr: 'المحرك مطفي = سحب اليوم', agents: A1, engine: false, orders: desk(4, 3), rules: [{ id: 'p', then: [pattern([leaf(RETRY, orders(1)), leaf(NEW, orders(1))])] }],
    steps: pulls('a1', 'N1 N2') },
  // ── refused at the door, in Arabic ──
  { id: 'refused-empty', titleAr: 'نمط فاضي', agents: A1, orders: [], rules: [{ id: 'p', then: [pattern([])] }], steps: [], refused: 'النمط فاضي' },
  { id: 'refused-zero-orders', titleAr: 'خطوة بصفر طلبات', agents: A1, orders: [], rules: [{ id: 'p', then: [pattern([leaf(NEW, orders(0))])] }], steps: [], refused: 'عدد الطلبات من 1' },
  { id: 'refused-unknown-basket', titleAr: 'سلة مش موجودة', agents: A1, orders: [], rules: [{ id: 'p', then: [pattern([leaf('NOPE' as Bucket, orders(1))])] }], steps: [], refused: 'السلة مش موجودة' },
  { id: 'refused-four-levels', titleAr: 'تعشيش 4 مستويات', agents: A1, orders: [], rules: [{ id: 'p', then: [pattern([group(1, [group(1, [group(1, [group(1, [leaf(NEW, orders(1))])])])])])] }], steps: [], refused: 'التعشيش أكتر من' },
  { id: 'refused-too-many-steps', titleAr: 'خطوات أكتر من 48 بعد الفرد', agents: A1, orders: [], rules: [{ id: 'p', then: [pattern([group(50, [leaf(NEW, orders(1))])])] }], steps: [], refused: 'أكتر من 48 خطوة' },
  { id: 'refused-group-zero-times', titleAr: 'مجموعة صفر مرات', agents: A1, orders: [], rules: [{ id: 'p', then: [pattern([group(0, [leaf(NEW, orders(1))])])] }], steps: [], refused: 'عدد مرات المجموعة' },
  { id: 'refused-unknown-field', titleAr: 'فلتر على حقل مش معروف', agents: A1, orders: [], rules: [{ id: 'p', then: [pattern([leaf(NEW, orders(1), when('customer.phone', 'is', '1'))])] }], steps: [], refused: 'الحقل مش موجود بالسجل' },
  { id: 'refused-no-length', titleAr: 'خطوة بلا طول', agents: A1, orders: [], rules: [{ id: 'p', then: [pattern([{ bucket: NEW } as Node])] }], steps: [], refused: 'لازم إلها طول' },
  { id: 'refused-added-not-replaced', titleAr: 'نمط بطريقة يضيف', agents: A1, orders: [], rules: [{ id: 'p', blend: 'ADD', then: [pattern([leaf(NEW, orders(1))])] }], steps: [], refused: 'ما بيمشي مع طريقة الدمج' },
];
