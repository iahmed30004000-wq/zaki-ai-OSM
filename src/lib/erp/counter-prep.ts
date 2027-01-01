import { Prisma } from '@prisma/client';
import { db } from '../db';
import { logAudit } from '../audit';
import { holdingWhere } from '../reservation';
import { applyBackfill, diffAgainstCounters, planBackfill, readBackfillFacts, stepsFor, type Difference, type Finding, type NoteCode, type Plan, type ProblemCode, type StoreFacts } from './backfill';
import { NOTE_AR, PROBLEM_AR } from './backfill-report';
import { counterModeOf, type CounterMode } from './counter-mode';
import { counterPreparedKey, counterPreparedOf, type PreparedMark } from './counter-prepared';
import { SHADOW_DIFF_ACTION, type ShadowOrder } from './shadow';
import { SHELF_BUDGET_MS, shadowWorkOf, shelfCatchUp } from './shadow-shelf';
import type { SwitchError } from './switches';

/**
 * «جهّز العدّاد» — THE OWNER FILLS A COUNTRY'S STOCK COUNTERS FROM THE SITE, BEFORE «مراقبة» (STK-48; the owner's standing rule: no link or switch is set by a server command).
 *
 * What the server scripts did (`scripts/erp/backfill-counters.ts`, `compare-counters.ts`) and the catch-up that had no door at all, as two calls of one country of THIS company:
 *
 *   preview  READ ONLY (REPEATABLE READ, read-only by the database itself): the plan of the backfill (`readBackfillFacts` → `planBackfill`), the problems that stop it in the owner's
 *            words (names, never ids), the rows it would write, the orders holding stock the catch-up would walk, and today's compare. Writes nothing.
 *   prepare  ONE transaction (REPEATABLE READ, like the script): refused while any problem is open; otherwise `applyBackfill` (only rows that do not exist yet) → the catch-up
 *            (`shelfCatchUp` over the country's orders that hold stock — `holdingWhere`, the one definition of «holding») → `diffAgainstCounters` over the country's warehouses,
 *            which must be EMPTY or the whole transaction rolls back with an Arabic sentence. Then the mark `erp.counter.prepared:<countryId>` (when · who · run label · counts) is
 *            written in the same transaction, and one audit row `ERP_COUNTER_PREPARED` after it. A second press writes nothing and says so.
 *
 * It never changes an order, a batch, a product or a price: the counter rows go through the one writer (`applyCounterOp`), the catch-up through the shadow's own (`shadowShelf`), and no
 * outbox row is written by the backfill. No customer column is selected anywhere (a source test reads this file). Two presses at once: the second is told to wait (an advisory lock).
 */

type Tx = Prisma.TransactionClient;

/** How many orders the catch-up reads at once (its four bulk statements take an id list): the shadow's own budgets (`SHELF_BUDGET_MS`, `TX_MAX_WRITES`) still cap the whole transaction. */
export const CATCH_UP_CHUNK = 200;
const PREVIEW_TIMEOUT_MS = 2 * 60_000;
const PREPARE_TIMEOUT_MS = 5 * 60_000;

/** What to do about each problem, in the owner's words — where it is fixed in the site. */
export const FIX_AR: Record<ProblemCode, string> = {
  STORE_NOT_PLACED: 'من «أرصدة المخزون» اضغط «وزّع الرصيد على المخازن» لهالمتاجر.',
  PRODUCT_NOT_LINKED: 'الربط بصنف «الإدارة العامة» بينعمل من تطبيق الإدارة العامة.',
  VARIANT_NOT_LINKED: 'ربط الخيار بخيار «الإدارة العامة» بينعمل من تطبيق الإدارة العامة.',
  UNPLACED_STOCK_NO_HOME: 'من «أرصدة المخزون» اضغط «ضمّ البضاعة القديمة لمخزنها».',
  UNSOURCED_HOLD_NO_HOME: 'من «أرصدة المخزون» اضغط «ضمّ البضاعة القديمة لمخزنها».',
  VARIANT_HOLD_UNASSIGNED: 'حدّد الخيارات على الطلبات الماسكة لهالمنتجات (الإضافة ما إلها خيار).',
  HOLD_MISMATCH: 'هاد بدو فحص قبل التجهيز: خبّر الدعم الفني.',
  NEGATIVE_TOTAL: 'راجع سندات الإخراج والنقل المنتظرة على هالمخزن.',
  VARIANT_TOTAL_DIFFERS: 'صحّح جرد الخيارات لحتى مجموعها يساوي رصيد المنتج.',
};
/** Problems whose `units` is a count of pieces worth saying (the others carry a signed difference or nothing). */
const UNITS_SAID: ReadonlySet<ProblemCode> = new Set(['UNPLACED_STOCK_NO_HOME', 'UNSOURCED_HOLD_NO_HOME', 'VARIANT_HOLD_UNASSIGNED']);

export interface Names {
  stores: ReadonlyMap<string, string>;
  products: ReadonlyMap<string, string>;
  variants: ReadonlyMap<string, string>;
  warehouses: ReadonlyMap<string, string>;
  /** ERP item key → a product name that carries it (for a difference, which speaks in counter keys) */
  items: ReadonlyMap<string, string>;
}

const SHOWN = 3;
function listOf(labels: readonly string[]): string {
  const uniq = [...new Set(labels)];
  const shown = uniq.slice(0, SHOWN).map((l) => `«${l}»`).join('، ');
  return uniq.length > SHOWN ? `${shown} و${uniq.length - SHOWN} غيرهم` : shown;
}

function labelOf(f: Finding<string>, n: Names): string {
  const store = n.stores.get(f.storeId) ?? (f.code === 'STORE_NOT_PLACED' ? f.detail : undefined) ?? 'متجر بلا اسم';
  if (!f.productId) return store;
  let what = n.products.get(f.productId) ?? (f.code === 'PRODUCT_NOT_LINKED' ? f.detail : undefined) ?? 'منتج بلا اسم';
  if (f.variantId) what += ` — ${n.variants.get(f.variantId) ?? (f.code === 'VARIANT_NOT_LINKED' ? f.detail : undefined) ?? 'خيار'}`;
  if (f.warehouseId) what += ` بـ${n.warehouses.get(f.warehouseId) ?? 'مخزن'}`;
  return what;
}

/** The plan's problems and notes as the owner reads them: one sentence per kind, a few names, what to do. Pure. Names only — never a customer, never an id. */
export function prepSentences(plan: Pick<Plan, 'problems' | 'notes'>, names: Names): { problems: string[]; notes: string[] } {
  const group = <C extends string>(list: readonly Finding<C>[]) => {
    const m = new Map<C, Finding<C>[]>();
    for (const f of list) m.set(f.code, [...(m.get(f.code) ?? []), f]);
    return m;
  };
  const problems: string[] = [];
  for (const [code, list] of group(plan.problems)) {
    const units = UNITS_SAID.has(code) ? list.reduce((a, f) => a + (f.units ?? 0), 0) : 0;
    problems.push(`${PROBLEM_AR[code]}: ${listOf(list.map((f) => labelOf(f, names)))}${units ? ` (${units} وحدة)` : ''}. ${FIX_AR[code]}`);
  }
  const notes: string[] = [];
  for (const [code, list] of group(plan.notes)) {
    if (code === 'TEST_STORE_LEFT_OUT') {
      notes.push(`${NOTE_AR[code]}: ${listOf(list.map((f) => labelOf(f, names)))}.`);
      continue;
    }
    const units = list.reduce((a, f) => a + (f.units ?? 0), 0);
    notes.push(`${NOTE_AR[code as NoteCode]} (${units} وحدة).`);
  }
  return { problems, notes };
}

/** A difference of the compare in the owner's words (a warehouse and a product name, never a key). Pure. */
export function differenceSentence(d: Difference, names: Names): string {
  const fig = (x?: { available: number; reserved: number; shipped: number }) => (x ? `متاح ${x.available} · محجوز ${x.reserved} · مشحون ${x.shipped}` : 'ما في');
  const kind = d.kind === 'MISSING' ? 'ناقص بالعدّاد' : d.kind === 'UNEXPECTED' ? 'زيادة بالعدّاد' : 'فرق';
  return `${kind}: «${names.items.get(d.itemKey) ?? 'صنف'}» بـ«${names.warehouses.get(d.warehouseId) ?? 'مخزن'}» — الرفوف (${fig(d.plan)}) والعدّاد (${fig(d.counter)})`;
}

export interface PrepPreview {
  countryId: string;
  countryName: string;
  mode: CounterMode;
  prepared: PreparedMark | null;
  canPrepare: boolean;
  /** why «جهّز العدّاد» is shut, or null */
  blockedBecause: string | null;
  problems: string[];
  notes: string[];
  plan: { rows: number; available: number; reserved: number; shipped: number };
  write: { newRows: number; alreadyThere: number; differing: number };
  holding: { orders: number; withCounterLines: number };
  /** the compare now (the plan against this country's counters); 0 when they agree */
  differences: number;
  /** the counts above, in sentences */
  summary: string[];
}

export type PrepError = SwitchError & { problems?: string[] };

interface Look {
  plan: Plan;
  facts: StoreFacts[];
  names: Names;
  /** the warehouses whose counters belong to this country (its own, and any its plan writes to) */
  scope: string[];
  /** the country's own warehouses */
  own: string[];
  holding: Map<string, ShadowOrder>;
  withCounterLines: number;
  write: PrepPreview['write'];
}

async function lookAt(tx: Tx, companyId: string, country: { id: string; allowNegativeStock: boolean }): Promise<Look> {
  const facts = await readBackfillFacts(tx, { companyId, countryId: country.id });
  const plan = planBackfill(facts);
  const warehouses = await tx.warehouse.findMany({ where: { companyId }, select: { id: true, name: true, countryId: true }, orderBy: { id: 'asc' } });
  const own = warehouses.filter((w) => w.countryId === country.id).map((w) => w.id);
  const scope = [...new Set([...own, ...plan.rows.map((r) => r.warehouseId)])].sort();

  const existing = scope.length
    ? await tx.stockCounter.findMany({ where: { companyId, warehouseId: { in: scope } }, select: { warehouseId: true, itemKey: true, variantKey: true, available: true, reserved: true, shipped: true } })
    : [];
  const key = (r: { warehouseId: string; itemKey: string; variantKey: string }) => `${r.warehouseId}\u0000${r.itemKey}\u0000${r.variantKey}`;
  const have = new Map(existing.map((r) => [key(r), r]));
  const write = { newRows: 0, alreadyThere: 0, differing: 0 };
  for (const r of plan.rows) {
    const c = have.get(key(r));
    if (c) {
      write.alreadyThere++;
      if (c.available !== r.available || c.reserved !== r.reserved || c.shipped !== r.shipped) write.differing++;
    } else if (stepsFor(r).length > 0) write.newRows++;
  }

  const holding = await holdingOrders(tx, companyId, country);
  const ids = [...holding.keys()];
  const withCounterLines = ids.length
    ? Number((await tx.$queryRaw<{ n: number }[]>`SELECT COUNT(DISTINCT "order_id")::int AS n FROM "stock_counter_events" WHERE "company_id" = ${companyId} AND "order_id" = ANY(${ids})`)[0]?.n ?? 0)
    : 0;

  const names: Names = {
    stores: new Map(facts.map((s) => [s.storeId, s.name])),
    products: new Map(facts.flatMap((s) => s.products.map((p) => [p.productId, p.name] as const))),
    variants: new Map(facts.flatMap((s) => s.products.flatMap((p) => p.variants.map((v) => [v.variantId, v.label] as const)))),
    warehouses: new Map(warehouses.map((w) => [w.id, w.name])),
    items: new Map(facts.flatMap((s) => s.products.filter((p) => p.erpItemId).map((p) => [p.erpItemId!, p.name] as const))),
  };
  return { plan, facts, names, scope, own, holding, withCounterLines, write };
}

/**
 * The country's orders that hold stock today — `holdingWhere`, the one definition the shelves and the backfill read (a line or an add-on with `reservedQty > 0` of an order that is not
 * refused, cancelled or delivered), per real store (a bench store never touches a counter). Answered as the shadow's own order facts, so the catch-up needs no second read.
 */
async function holdingOrders(tx: Tx, companyId: string, country: { id: string; allowNegativeStock: boolean }): Promise<Map<string, ShadowOrder>> {
  const stores = await tx.store.findMany({ where: { companyId, countryId: country.id, isTest: false }, select: { id: true }, orderBy: { id: 'asc' } });
  const orderIds = new Set<string>();
  for (const s of stores) {
    const productIds = (await tx.product.findMany({ where: { companyId, storeId: s.id }, select: { id: true } })).map((p) => p.id);
    if (productIds.length === 0) continue;
    const where = holdingWhere({ companyId, productId: { in: productIds }, storeId: s.id });
    for (const r of await tx.orderItem.findMany({ where, select: { orderId: true }, distinct: ['orderId'] })) orderIds.add(r.orderId);
    for (const r of await tx.orderAddOn.findMany({ where, select: { orderId: true }, distinct: ['orderId'] })) orderIds.add(r.orderId);
  }
  const out = new Map<string, ShadowOrder>();
  const ids = [...orderIds].sort();
  for (let i = 0; i < ids.length; i += 1000) {
    const rows = await tx.order.findMany({ where: { companyId, id: { in: ids.slice(i, i + 1000) } }, select: { id: true, orderNumber: true, storeId: true } });
    for (const o of rows) {
      if (!o.storeId) continue;
      out.set(o.id, { companyId, orderNumber: o.orderNumber, store: { id: o.storeId, countryId: country.id, country: { allowNegativeStock: country.allowNegativeStock } } });
    }
  }
  return out;
}

/**
 * The compare of ONE country: the plan against the counters of its warehouses (and of any warehouse its plan writes to). A counter row the plan does not name is «UNEXPECTED» only
 * in the country's OWN warehouses — another country's stores may keep counters in a warehouse this plan also writes to, and those are not this country's to judge.
 */
async function compareCountry(tx: Tx, companyId: string, look: Pick<Look, 'plan' | 'scope' | 'own'>): Promise<Difference[]> {
  const own = new Set(look.own);
  return (await diffAgainstCounters(tx, companyId, look.plan, look.scope)).filter((d) => d.kind !== 'UNEXPECTED' || own.has(d.warehouseId));
}

const shadowDiffRows = (tx: Tx, companyId: string) => tx.auditLog.count({ where: { companyId, action: SHADOW_DIFF_ACTION } });

function totals(plan: Plan) {
  return plan.rows.reduce((a, r) => ({ rows: a.rows + 1, available: a.available + r.available, reserved: a.reserved + r.reserved, shipped: a.shipped + r.shipped }), { rows: 0, available: 0, reserved: 0, shipped: 0 });
}

function summaryOf(p: Pick<PrepPreview, 'plan' | 'write' | 'holding' | 'differences'>): string[] {
  const out: string[] = [];
  if (p.plan.rows === 0) out.push('ما في بضاعة ولا طلبات ماسكة بمتاجر هالبلد: ما في صفوف عدّاد تنكتب.');
  else out.push(`حساب الرفوف: ${p.plan.rows} صف عدّاد · متاح ${p.plan.available} · محجوز ${p.plan.reserved} · مشحون ${p.plan.shipped}.`);
  if (p.write.newRows > 0) out.push(`رح ينكتب ${p.write.newRows} صف جديد.`);
  if (p.write.alreadyThere > 0) out.push(`${p.write.alreadyThere} صف موجود من قبل وما رح ينلمس${p.write.differing ? `، منهم ${p.write.differing} مختلف عن الرفوف` : ''}.`);
  out.push(
    p.holding.orders > 0
      ? `اللحاق رح يمرّ على ${p.holding.orders} طلب ماسك بضاعة${p.holding.withCounterLines ? ` (${p.holding.withCounterLines} منهم إلهم حركة على العدّاد من قبل)` : ' (ولا واحد منهم إلو حركة على العدّاد، فما رح يتحرّك شي)'}.`
      : 'ما في طلبات ماسكة بضاعة: اللحاق ما عندو شي.'
  );
  if (p.write.alreadyThere > 0) out.push(p.differences === 0 ? 'المقارنة هلّق: صفر فروقات بين العدّاد والرفوف.' : `المقارنة هلّق: ${p.differences} فرق بين العدّاد والرفوف.`);
  return out;
}

/**
 * Only an OFF country is prepared: in SHADOW the live writers already move the counters (a long press would hold their rows and make their 400 ms savepoints give up — a
 * difference the press's own snapshot could not see), and ON has its own count.
 */
const MODE_NOT_OFF_REASON = 'العدّاد بهالبلد مش «مطفي»: بيتجهّز بس وهو مطفي (بـ«مراقبة» الطلبات نفسها بتحرّكو).';
const BLOCKED_REASON = 'في شغلات لازم تنحل أول (مكتوبة تحت).';

async function countryOf(companyId: string, countryId: string) {
  return db.country.findFirst({ where: { id: countryId, companyId }, select: { id: true, name: true, allowNegativeStock: true } });
}
const notFound: SwitchError = { ok: false, status: 404, code: 'NOT_FOUND', error: 'ما لقينا هالبلد.' };

/** READ ONLY: what «جهّز العدّاد» would do for this country now. Writes nothing (the transaction is read-only by the database itself). */
export async function previewCounterPrep(companyId: string, countryId: string): Promise<{ ok: true; preview: PrepPreview } | SwitchError> {
  const country = await countryOf(companyId, countryId);
  if (!country) return notFound;
  const preview = await db.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const mode = await counterModeOf(tx, country.id);
      const prepared = await counterPreparedOf(tx, country.id);
      const look = await lookAt(tx, companyId, country);
      const differences = look.write.alreadyThere > 0 ? (await compareCountry(tx, companyId, look)).length : 0;
      const { problems, notes } = prepSentences(look.plan, look.names);
      const blockedBecause = mode !== 'OFF' ? MODE_NOT_OFF_REASON : problems.length ? BLOCKED_REASON : null;
      const base = { plan: totals(look.plan), write: look.write, holding: { orders: look.holding.size, withCounterLines: look.withCounterLines }, differences };
      return { countryId: country.id, countryName: country.name, mode, prepared, canPrepare: blockedBecause === null, blockedBecause, problems, notes, ...base, summary: summaryOf(base) } satisfies PrepPreview;
    },
    { timeout: PREVIEW_TIMEOUT_MS, maxWait: 10_000 }
  );
  return { ok: true, preview };
}

class Refusal extends Error {
  constructor(readonly answer: PrepError) {
    super(answer.code);
  }
}

export interface PrepResult {
  /** true = the counters were already prepared and agree: nothing was written */
  already: boolean;
  written: number;
  alreadyThere: number;
  caughtUp: number;
  holding: number;
  message: string;
}

/**
 * THE PRESS. One transaction: refused with the problems while any is open; otherwise the rows → the catch-up → the compare (must be zero, or everything rolls back) → the mark.
 * The audit row is written after the commit (`logAudit` never throws). A second press finds every row there, nothing to move and the mark: it writes nothing and says so.
 */
export async function prepareCounter(companyId: string, actorId: string, countryId: string): Promise<{ ok: true; result: PrepResult } | PrepError> {
  const country = await countryOf(companyId, countryId);
  if (!country) return notFound;
  const refuse = (status: number, code: string, error: string, problems?: string[]): never => {
    throw new Refusal({ ok: false, status, code, error, ...(problems ? { problems } : {}) });
  };
  let out: { already: boolean; prior: PreparedMark | null; mark: PreparedMark };
  try {
    out = await db.$transaction(
      async (tx) => {
        // two presses at once: the second is told to wait, it does not queue behind the first (its snapshot would be older than the rows the first writes)
        const [{ locked }] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${`erp.counter.prepare:${country.id}`})) AS locked`;
        if (!locked) refuse(409, 'BUSY', 'في تجهيز تاني لهالبلد شغّال هلّق. استنى شوي وجرّب.');
        const mode = await counterModeOf(tx, country.id);
        if (mode !== 'OFF') refuse(409, 'MODE_NOT_OFF', MODE_NOT_OFF_REASON);
        const prior = await counterPreparedOf(tx, country.id);
        const look = await lookAt(tx, companyId, country);
        if (look.plan.problems.length > 0) refuse(409, 'PREP_BLOCKED', 'ما انكتب شي: في شغلات لازم تنحل أول.', prepSentences(look.plan, look.names).problems);

        const at = new Date().toISOString();
        const run = `prep-${country.id.slice(0, 8)}-${at.replace(/[:.]/g, '-')}`;
        const report = await applyBackfill(tx, companyId, run, look.plan);

        // THE CATCH-UP: every order that holds stock is brought to its shelf state (SHIP / UNSHIP on its own counter lines). The shadow's budgets cap one transaction: a walk they cut
        // short is not a success — the compare would not be the whole truth — so it rolls back and says so.
        const before = shadowWorkOf(tx).writes;
        const diffRowsBefore = await shadowDiffRows(tx, companyId);
        const ids = [...look.holding.keys()];
        let left = 0;
        for (let i = 0; i < ids.length && left === 0; i += CATCH_UP_CHUNK) {
          const chunk = new Map(ids.slice(i, i + CATCH_UP_CHUNK).map((id) => [id, look.holding.get(id)!] as const));
          left = (await shelfCatchUp(tx, chunk, SHELF_BUDGET_MS)).left;
          if (left > 0) left += Math.max(0, ids.length - i - CATCH_UP_CHUNK);
        }
        const work = shadowWorkOf(tx);
        if (left > 0 || work.stopped) refuse(409, 'CATCH_UP_TOO_BIG', `اللحاق ما لحق يخلّص بمرة وحدة${left ? ` (ضلّ ${left} طلب)` : ''}، فرجّعنا كل شي وما انكتب شي. خبّر الدعم الفني.`);
        const caughtUp = work.writes - before;
        // a move the shadow gave up on (a refusal, a lock it could not have, an error) leaves a SHADOW_DIFF and is not a success, whatever the compare says
        if ((await shadowDiffRows(tx, companyId)) !== diffRowsBefore) refuse(409, 'CATCH_UP_FAILED', 'اللحاق ما قدر يحرّك كل الطلبات الماسكة، فرجّعنا كل شي وما انكتب شي. جرّب كمان مرة، وإذا تكرّر خبّر الدعم الفني.');

        const diffs = await compareCountry(tx, companyId, look);
        if (diffs.length > 0) {
          const first = diffs.slice(0, 3).map((d) => differenceSentence(d, look.names));
          refuse(409, 'COUNTERS_DIFFER', `بعد الكتابة العدّاد ما طابق الرفوف (${diffs.length} فرق)، فرجّعنا كل شي وما انكتب شي.`, first);
        }

        const mark: PreparedMark = { at, byId: actorId, run, written: report.written, alreadyThere: report.alreadyThere, caughtUp, holding: ids.length, rows: look.plan.rows.length };
        if (prior && report.written === 0 && caughtUp === 0) return { already: true, prior, mark: prior };
        const value = JSON.stringify(mark);
        await tx.systemSetting.upsert({ where: { key: counterPreparedKey(country.id) }, create: { key: counterPreparedKey(country.id), value, updatedById: actorId }, update: { value, updatedById: actorId } });
        return { already: false, prior, mark };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: PREPARE_TIMEOUT_MS, maxWait: 10_000 }
    );
  } catch (e) {
    if (e instanceof Refusal) return e.answer;
    // REPEATABLE READ: an order that moved a counter row while this ran makes the database refuse the write (40001) — nothing was written; the press is simply made again
    const code = (e as { code?: string })?.code;
    if (code === 'P2034' || /could not serialize|40001/.test(String((e as Error)?.message ?? ''))) return { ok: false, status: 409, code: 'RETRY', error: 'تحرّكت طلبات بنفس اللحظة، فما انكتب شي. اضغط «جهّز العدّاد» كمان مرة.' };
    throw e;
  }
  const m = out.mark;
  if (!out.already) {
    await logAudit({
      companyId,
      userId: actorId,
      action: 'ERP_COUNTER_PREPARED',
      entity: 'Country',
      entityId: country.id,
      previousData: out.prior ? { at: out.prior.at, run: out.prior.run } : null,
      newData: { run: m.run, written: m.written, alreadyThere: m.alreadyThere, caughtUp: m.caughtUp, holding: m.holding, rows: m.rows },
    });
  }
  const message = out.already
    ? 'العدّاد جاهز من قبل والمقارنة صفر فروقات: ما انكتب شي.'
    : `تمّ: انكتب ${m.written} صف عدّاد${m.alreadyThere ? ` (و${m.alreadyThere} كانوا موجودين)` : ''}، واللحاق مرّ على ${m.holding} طلب ماسك بضاعة (تحرّك منهم ${m.caughtUp})، والمقارنة صفر فروقات. هلّق فيك تحوّل البلد لـ«مراقبة»، والأحسن فوراً قبل ما تتحرّك طلبات.`;
  return { ok: true, result: { already: out.already, written: out.already ? 0 : m.written, alreadyThere: m.alreadyThere, caughtUp: out.already ? 0 : m.caughtUp, holding: m.holding, message } };
}
