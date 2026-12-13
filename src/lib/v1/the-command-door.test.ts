import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — `GET /api/v1/command/snapshot`, Zaki Command's one read-only door.
 *
 * WHAT MUST WORK
 *   1. The answer is exactly the envelope Command was promised — `{system, version, generated_at, range, data:{registry,
 *      orders_daily, confirmation_daily, delivery, finance, stock, ops}}` — and validates against `contracts/oms-command.v1`.
 *   2. Every figure equals what an OMS screen shows for the same range: the daily orders add up to the dashboard's
 *      `getCompanyAnalytics`, the confirmation rows to the team leader's `systemNumbers`, the wallets to `walletBalance`, the
 *      parcels to the tracking list's late badge.
 *   3. No customer name, phone, address, no order id or number, no staff name or id can appear: the readers never SELECT them (proved
 *      on the real call arguments) and the answer carries none of the planted values (proved on a book full of them).
 *   4. Scope `command.read`: a key of any other system is 403, the Command key reads nothing else, a country-bound key is refused,
 *      revoked/expired is 401, over the allowance is 429. Range required, real days, ≤ 100 days.
 *   5. Read only, no model, no call out: nothing in the door writes, imports the AI layer or calls `fetch`.
 *
 * THE EDGE CASES THAT MATTER
 *   a bench store is in the registry (flagged) and in no figure · a superseded order is no second sale · a cancelled expense costs
 *   nothing · a partial delivery counts as delivered at what was collected · an agent claiming one order twice pulls it once · an
 *   agent's last decision on an order stands · a day is the STORE'S day · nothing the OMS does not record is invented (`cod_fee`
 *   null, an average with no record null).
 *
 * BLOCKERS: CI red or an old test red · money arithmetic changed (nothing here changes any) · order creation changed (none) ·
 * customer data to a model (none can) · a secret exposed (a provider's credentials are never selected) · a migration (none).
 * ═══════════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;

const NOW = new Date('2026-12-04T09:00:00.000Z');
const at = (iso: string) => new Date(iso);

// ───────────────────────────── the in-memory book ─────────────────────────────

const h = vi.hoisted(() => {
  const tables: Record<string, Row[]> = {};
  const calls: { table: string; method: string; args: Row }[] = [];

  const matches = (row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([key, want]) => {
      if (key === 'OR') return (want as Row[]).some((w) => matches(row, w));
      if (key === 'AND') return (Array.isArray(want) ? (want as Row[]) : [want as Row]).every((w) => matches(row, w));
      if (key === 'NOT') return !(Array.isArray(want) ? (want as Row[]).some((w) => matches(row, w)) : matches(row, want as Row));
      return ok(row[key], want);
    });
  const time = (v: unknown) => (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : NaN);
  function ok(have: unknown, want: unknown): boolean {
    if (want === null) return have === null || have === undefined;
    if (want instanceof Date) return have instanceof Date && have.getTime() === want.getTime();
    if (want && typeof want === 'object') {
      const w = want as Row;
      if ('some' in w) return ((have as Row[] | undefined) ?? []).some((r) => matches(r, w.some));
      if ('isNot' in w) return w.isNot === null ? have !== null && have !== undefined : !matches((have ?? {}) as Row, w.isNot);
      if ('contains' in w) return typeof have === 'string' && have.includes(w.contains as string);
      if ('in' in w) return (w.in as unknown[]).includes(have);
      if ('notIn' in w) return !(w.notIn as unknown[]).includes(have);
      if ('not' in w) return w.not === null ? have !== null && have !== undefined : have !== w.not;
      if ('gte' in w || 'gt' in w || 'lt' in w || 'lte' in w) {
        const t = time(have);
        if (Number.isNaN(t)) return false;
        return (
          (w.gte === undefined || t >= time(w.gte)) &&
          (w.gt === undefined || t > time(w.gt)) &&
          (w.lt === undefined || t < time(w.lt)) &&
          (w.lte === undefined || t <= time(w.lte))
        );
      }
      if (have === null || have === undefined) return false;
      return matches(have as Row, w);
    }
    return have === want;
  }

  /** `select` is honoured: a column the reader did not name is not handed back, so a missing name shows up as a failing figure. */
  const project = (row: Row, select?: Row): Row => {
    if (!select) return row;
    const out: Row = {};
    for (const [k, v] of Object.entries(select)) {
      if (v === true) out[k] = row[k];
      else if (v && typeof v === 'object' && 'select' in (v as Row)) {
        const rel = row[k];
        out[k] = Array.isArray(rel) ? rel.map((r) => project(r, (v as Row).select)) : rel ? project(rel, (v as Row).select) : rel;
      }
    }
    return out;
  };
  const sortBy = (rows: Row[], orderBy?: Row | Row[]) => {
    const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).map((o) => Object.entries(o)[0] as [string, 'asc' | 'desc']);
    if (!keys.length) return rows;
    return [...rows].sort((a, b) => {
      for (const [k, dir] of keys) {
        const x = a[k] instanceof Date ? a[k].getTime() : a[k];
        const y = b[k] instanceof Date ? b[k].getTime() : b[k];
        if (x === y) continue;
        return ((x ?? 0) < (y ?? 0) ? -1 : 1) * (dir === 'desc' ? -1 : 1);
      }
      return 0;
    });
  };
  const sums = (rows: Row[], spec: Row) => Object.fromEntries(Object.keys(spec).map((k) => [k, rows.length ? rows.reduce((s, r) => s + Number(r[k] ?? 0), 0) : null]));

  const table = (name: string) => {
    const rec = (method: string, args: Row) => calls.push({ table: name, method, args });
    const rows = () => tables[name] ?? [];
    return {
      findMany: vi.fn(async (q: Row = {}) => {
        rec('findMany', q);
        let out = sortBy(rows().filter((r) => matches(r, q.where)), q.orderBy);
        if (typeof q.take === 'number') out = out.slice(0, q.take);
        return out.map((r) => project(r, q.select));
      }),
      findFirst: vi.fn(async (q: Row = {}) => {
        rec('findFirst', q);
        const first = sortBy(rows().filter((r) => matches(r, q.where)), q.orderBy)[0];
        return first ? project(first, q.select) : null;
      }),
      findUnique: vi.fn(async (q: Row = {}) => {
        rec('findUnique', q);
        const first = rows().find((r) => matches(r, q.where));
        return first ? project(first, q.select) : null;
      }),
      count: vi.fn(async (q: Row = {}) => {
        rec('count', q);
        return rows().filter((r) => matches(r, q.where)).length;
      }),
      aggregate: vi.fn(async (q: Row = {}) => {
        rec('aggregate', q);
        const hit = rows().filter((r) => matches(r, q.where));
        const out: Row = {};
        if (q._sum) out._sum = sums(hit, q._sum);
        if (q._count) out._count = { _all: hit.length };
        if (q._max) out._max = Object.fromEntries(Object.keys(q._max).map((k) => [k, hit.length ? hit.map((r) => r[k]).sort().at(-1) : null]));
        return out;
      }),
      groupBy: vi.fn(async (q: Row) => {
        rec('groupBy', q);
        const hit = rows().filter((r) => matches(r, q.where));
        const groups = new Map<string, Row[]>();
        for (const r of hit) {
          const key = JSON.stringify((q.by as string[]).map((k) => r[k]));
          groups.set(key, [...(groups.get(key) ?? []), r]);
        }
        return [...groups.values()].map((g) => ({
          ...Object.fromEntries((q.by as string[]).map((k) => [k, g[0][k]])),
          ...(q._count ? { _count: { _all: g.length } } : {}),
          ...(q._sum ? { _sum: sums(g, q._sum) } : {}),
        }));
      }),
      update: vi.fn(async () => ({})),
    };
  };
  const cache: Record<string, ReturnType<typeof table>> = {};
  /**
   * F-48 · A-063: `deliveredPerProduct` is one grouped statement now (it used to read every delivered line and add them in the process). The double answers it from the
   * same `orderItem` rows by the same words — the order is this company's and store's, DELIVERED, delivered on or after `since`; a line counts `deliveredQty` else
   * `quantity + freeQuantity`, and one that delivered nothing is left out; per product the units, the lines and the latest delivery. The real statement is held to the old
   * read, number for number, on a real PostgreSQL (`scripts/verify-on-postgres/delivered-per-product.mjs`).
   */
  const queryRaw = async (_s: TemplateStringsArray, companyId: string, storeId: string, sinceIso: string) => {
    const since = new Date(sinceIso);
    const by = new Map<string, { units: number; lines: number; lastAt: Date }>();
    for (const l of tables.orderItem ?? []) {
      const o = l.order as Row;
      if (o.companyId !== companyId || o.storeId !== storeId || o.shippingStatus !== 'DELIVERED' || !(o.deliveredAt instanceof Date) || o.deliveredAt < since) continue;
      const units = (l.deliveredQty as number | null) ?? (l.quantity as number) + (l.freeQuantity as number);
      if (units <= 0) continue;
      const seen = by.get(l.productId as string);
      if (!seen) by.set(l.productId as string, { units, lines: 1, lastAt: o.deliveredAt });
      else {
        seen.units += units;
        seen.lines += 1;
        if (o.deliveredAt > seen.lastAt) seen.lastAt = o.deliveredAt;
      }
    }
    return [...by].map(([productId, v]) => ({ productId, units: BigInt(v.units), lines: BigInt(v.lines), lastAt: v.lastAt }));
  };
  const db = new Proxy({} as Record<string, ReturnType<typeof table>>, {
    get: (_t, name: string) => (name === '$queryRaw' ? (queryRaw as unknown as ReturnType<typeof table>) : (cache[name] ??= table(name))),
  });
  return { tables, calls, db };
});

vi.mock('@/lib/db', () => ({ db: h.db }));

import { getCompanyAnalytics } from '@/lib/analytics';
import { systemNumbers, dayRange } from '@/lib/eod-report';
import { canCollect } from '@/lib/parcel-tracking/priority';
import { readTrackingList } from '@/lib/parcel-tracking/list';
import { validate } from '@/lib/apps/contract';
import { GET as getSnapshot } from '@/app/api/v1/command/snapshot/route';
import { amountString } from './shape';
import { COMMAND_MAX_DAYS, readCommandRange, readCommandSnapshot } from './command';
import { agentRef } from './command-people';
import { COMMAND_SCOPES, MEDIABUYER_SCOPES, REPLIES_SCOPES, LANDING_SCOPES, V1_SCOPES, V1_SYSTEMS, hashToken } from './system-token';
import { keyScopeLacks } from './token-granter';
import type { SessionUser } from '@/types/auth';

// ───────────────────────────────── the fixture ─────────────────────────────────

const PII = {
  customerName: 'أبو أحمد الزبون',
  phone: '0936654998',
  address: 'الفرقان شارع الملك',
  orderNumber: 'SY-2026-0148',
  orderId: 'ord_secret_01',
  staffName: 'سارة المؤكدة',
  staffEmail: 'sara.secret@example.test',
  staffId: 'usr_secret_1',
  courierSecret: 'whsec_courier_secret',
  expenseTitle: 'راتب فلان الفلاني',
};

const S1 = { id: 'st_sy', companyId: 'c1', name: 'متجر سوريا', isTest: false, country: { code: 'SY', currencyCode: 'USD', minorUnit: 2, timezone: 'Asia/Damascus', name: 'سوريا' } };
const S2 = { id: 'st_jo', companyId: 'c1', name: 'متجر الأردن', isTest: false, country: { code: 'JO', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman', name: 'الأردن' } };
const SB = { id: 'st_bench', companyId: 'c1', name: 'منصة تجريب', isTest: true, country: S1.country };
const STORE_BY_ID = new Map([S1, S2, SB].map((s) => [s.id, s]));

let seq = 0;
/** An order with every column the readers may select, plus the customer fields they must never select. */
function order(over: Row): Row {
  const store = STORE_BY_ID.get(over.storeId)!;
  seq += 1;
  return {
    id: over.id ?? `ord_secret_${String(seq).padStart(2, '0')}`,
    companyId: 'c1',
    store,
    productId: 'p1',
    source: 'Facebook Ads',
    confirmationStatus: 'NEW',
    shippingStatus: 'NOT_READY',
    settlementStatus: 'NOT_APPLICABLE',
    totalAmount: 20,
    collectedAmount: null,
    estimatedCostOfGoods: 0,
    shippingCost: 0,
    deliveryProviderId: null,
    regionId: null,
    shippedAt: null,
    deliveredAt: null,
    returnedAt: null,
    returnReceipt: null,
    updatedAt: at('2026-12-03T10:00:00Z'),
    // What a screen shows and this door must never carry:
    orderNumber: PII.orderNumber,
    customer: { fullName: PII.customerName, phone: PII.phone, address: PII.address },
    deliveryAddress: PII.address,
    internalNotes: PII.customerName,
    ...over,
  };
}

function seed() {
  for (const k of Object.keys(h.tables)) delete h.tables[k];
  h.calls.length = 0;
  seq = 0;
  const T = h.tables;

  T.store = [S1, S2, SB];
  T.country = [
    { companyId: 'c1', isActive: true, code: 'SY', name: 'سوريا', currencyCode: 'USD', timezone: 'Asia/Damascus' },
    { companyId: 'c1', isActive: true, code: 'JO', name: 'الأردن', currencyCode: 'JOD', timezone: 'Asia/Amman' },
    { companyId: 'c1', isActive: false, code: 'ZZ', name: 'غير مفعّل', currencyCode: 'USD', timezone: 'UTC' },
  ];
  T.deliveryProvider = [
    { id: 'dp1', companyId: 'c1', code: 'ARX', name: 'أرامكس', apiCredentials: PII.courierSecret },
    { id: 'dp2', companyId: 'c1', code: 'LOC', name: 'توصيل محلي', apiCredentials: null },
  ];
  T.region = [
    { id: 'r1', name: 'دمشق', country: { companyId: 'c1' } },
    { id: 'r2', name: 'عمّان', country: { companyId: 'c1' } },
  ];
  T.deliveryFee = [
    { deliveryProviderId: 'dp1', regionId: 'r1', lateThresholdDays: 3 },
    { deliveryProviderId: 'dp2', regionId: 'r1', lateThresholdDays: 1 },
    { deliveryProviderId: 'dp1', regionId: 'r2', lateThresholdDays: 3 },
    { deliveryProviderId: 'dp2', regionId: 'r2', lateThresholdDays: 3 },
  ];
  T.product = [
    { id: 'p1', companyId: 'c1', storeId: 'st_sy', store: S1, sku: 'TIN01', name: 'منتج الطنين', batches: [] },
    { id: 'p2', companyId: 'c1', storeId: 'st_jo', store: S2, sku: 'BAL02', name: 'منتج البلسم', batches: [] },
    { id: 'pb', companyId: 'c1', storeId: 'st_bench', store: SB, sku: 'BEN01', name: 'منتج تجريب', batches: [] },
  ];
  // The batches: what is on the shelf, and at what cost.
  const batch = (over: Row) => ({ companyId: 'c1', quantityProduced: 100, quantitySold: 0, splitFromBatchId: null, inTransitTransferId: null, productionDate: at('2026-10-01T00:00:00Z'), ...over });
  T.productionBatch = [
    batch({ id: 'b1', productId: 'p1', storeId: 'st_sy', quantityRemaining: 40, costPerUnit: 5 }),
    batch({ id: 'b2', productId: 'p1', storeId: 'st_sy', quantityRemaining: 10, costPerUnit: 8, productionDate: at('2026-11-01T00:00:00Z') }),
    batch({ id: 'b3', productId: 'p2', storeId: 'st_jo', quantityRemaining: 25, costPerUnit: 2.5 }),
  ];
  T.product[0].batches = T.productionBatch.filter((b) => b.productId === 'p1');
  T.product[1].batches = T.productionBatch.filter((b) => b.productId === 'p2');

  // ── the orders ──
  T.order = [
    // Syria (USD), received 1–3 December
    order({ id: 'o1', storeId: 'st_sy', createdAt: at('2026-12-01T12:00:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', settlementStatus: 'PENDING', totalAmount: 30, estimatedCostOfGoods: 10, shippingCost: 3, deliveryProviderId: 'dp1', regionId: 'r1', shippedAt: at('2026-12-01T14:00:00Z'), deliveredAt: at('2026-12-03T14:00:00Z') }),
    order({ id: 'o2', storeId: 'st_sy', createdAt: at('2026-12-01T12:30:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'PARTIALLY_DELIVERED', settlementStatus: 'PENDING', totalAmount: 45, collectedAmount: 30, estimatedCostOfGoods: 15, shippingCost: 4, deliveryProviderId: 'dp1', regionId: 'r1', shippedAt: at('2026-11-29T00:00:00Z'), deliveredAt: at('2026-11-30T00:00:00Z') }),
    order({ id: 'o3', storeId: 'st_sy', createdAt: at('2026-12-01T13:00:00Z'), source: 'Landing Page', confirmationStatus: 'REJECTED' }),
    order({ id: 'o4', storeId: 'st_sy', createdAt: at('2026-12-02T12:00:00Z'), source: 'Landing Page', confirmationStatus: 'NO_ANSWER' }),
    order({ id: 'o5', storeId: 'st_sy', createdAt: at('2026-12-02T12:10:00Z'), confirmationStatus: 'NEW' }),
    order({ id: 'o6', storeId: 'st_sy', createdAt: at('2026-12-01T12:40:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'SHIPPED', totalAmount: 25, estimatedCostOfGoods: 8, shippingCost: 3, deliveryProviderId: 'dp2', regionId: 'r1', shippedAt: at('2026-12-01T15:00:00Z') }),
    order({ id: 'o7', storeId: 'st_sy', createdAt: at('2026-12-03T12:00:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'RETURNED', totalAmount: 30, estimatedCostOfGoods: 10, shippingCost: 3, deliveryProviderId: 'dp1', regionId: 'r1', shippedAt: at('2026-12-03T13:00:00Z'), returnedAt: at('2026-12-03T20:00:00Z') }),
    order({ id: 'o8', storeId: 'st_sy', createdAt: at('2026-12-03T12:30:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'RETURN_REQUESTED', totalAmount: 30, deliveryProviderId: 'dp1', regionId: 'r1', shippedAt: at('2026-12-03T13:00:00Z'), returnReceipt: { id: 'rr1' } }),
    // …and the ones that are not in the range
    order({ id: 'o9', storeId: 'st_sy', createdAt: at('2026-11-30T12:00:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', totalAmount: 500, deliveredAt: at('2026-12-01T12:00:00Z') }),
    order({ id: 'o10', storeId: 'st_sy', createdAt: at('2026-12-04T05:00:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', totalAmount: 600 }),
    // A superseded one (replaced by o5's twin, a courier transfer in REPLACE mode): not a second sale.
    order({ id: 'o11', storeId: 'st_sy', createdAt: at('2026-12-02T13:00:00Z'), replacedBy: { id: 'o5' }, activities: [{ action: 'COURIER_TRANSFERRED', metadata: '{"mode":"REPLACE","role":"ORIGINAL"}' }], confirmationStatus: 'CONFIRMED', totalAmount: 77 }),
    // Jordan (JOD), the dinar's three places
    order({ id: 'o12', storeId: 'st_jo', productId: 'p2', source: 'WhatsApp', createdAt: at('2026-12-01T12:00:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', settlementStatus: 'PENDING', totalAmount: 15.5, estimatedCostOfGoods: 5.25, shippingCost: 2.125, deliveryProviderId: 'dp1', regionId: 'r2', shippedAt: at('2026-12-01T13:00:00Z'), deliveredAt: at('2026-12-02T13:00:00Z') }),
    order({ id: 'o13', storeId: 'st_jo', productId: 'p2', source: 'WhatsApp', createdAt: at('2026-12-02T12:00:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', settlementStatus: 'SETTLED', totalAmount: 20.125, estimatedCostOfGoods: 6, shippingCost: 2, deliveryProviderId: 'dp2', regionId: 'r2', shippedAt: at('2026-12-02T12:30:00Z'), deliveredAt: at('2026-12-03T12:30:00Z') }),
    // The bench: in the registry, in no figure.
    order({ id: 'o14', storeId: 'st_bench', productId: 'pb', createdAt: at('2026-12-02T12:00:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', settlementStatus: 'PENDING', totalAmount: 999, deliveredAt: at('2026-12-03T12:00:00Z'), shippedAt: at('2026-12-02T13:00:00Z') }),
  ];
  // The old delivered record the shelf's rate is measured against: six parcels, delivered 20 days ago, two units each.
  const old = [1, 2, 3, 4, 5, 6].map((i) => order({ id: `old${i}`, storeId: 'st_sy', createdAt: at('2026-11-10T12:00:00Z'), confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED', settlementStatus: 'SETTLED', totalAmount: 10, deliveredAt: at('2026-11-14T09:00:00Z') }));
  T.order.push(...old);
  T.orderItem = old.map((o) => ({ companyId: 'c1', productId: 'p1', quantity: 2, freeQuantity: 0, deliveredQty: null, order: { companyId: 'c1', storeId: 'st_sy', shippingStatus: 'DELIVERED', deliveredAt: o.deliveredAt } }));

  // ── the confirmation team ──
  T.user = [
    { id: PII.staffId, companyId: 'c1', role: 'CONFIRMATION_AGENT', name: PII.staffName, email: PII.staffEmail },
    { id: 'usr_secret_2', companyId: 'c1', role: 'MODERATOR', name: 'محمد المشرف', email: 'm.secret@example.test' },
  ];
  const sy = (shippingStatus: string) => ({ storeId: 'st_sy', shippingStatus });
  const claim = (userId: string, orderId: string, iso: string, ord: Row) => ({ companyId: 'c1', action: 'CLAIMED', userId, orderId, createdAt: at(iso), order: ord });
  T.orderClaimHistory = [
    claim(PII.staffId, 'o1', '2026-12-01T10:00:00Z', sy('DELIVERED')),
    claim(PII.staffId, 'o1', '2026-12-01T10:05:00Z', sy('DELIVERED')), // the same order claimed twice: pulled once
    claim(PII.staffId, 'o2', '2026-12-01T10:10:00Z', sy('PARTIALLY_DELIVERED')),
    claim(PII.staffId, 'o3', '2026-12-01T10:20:00Z', sy('NOT_READY')),
    claim(PII.staffId, 'o4', '2026-12-02T10:00:00Z', sy('NOT_READY')),
    claim('usr_secret_2', 'o5', '2026-12-02T10:00:00Z', sy('NOT_READY')),
    claim('usr_secret_2', 'o6', '2026-12-02T10:10:00Z', sy('SHIPPED')),
  ];
  const decide = (changedById: string, orderId: string, newValue: string, iso: string, ord: Row) => ({
    companyId: 'c1', statusType: 'CONFIRMATION', changedById, orderId, newValue, createdAt: at(iso), order: { ...ord, rejectionReason: null },
  });
  T.orderStatusLog = [
    decide(PII.staffId, 'o1', 'CONFIRMED', '2026-12-01T10:30:00Z', sy('DELIVERED')),
    decide(PII.staffId, 'o2', 'CONFIRMED', '2026-12-01T10:40:00Z', sy('PARTIALLY_DELIVERED')),
    decide(PII.staffId, 'o3', 'REJECTED', '2026-12-01T10:50:00Z', sy('NOT_READY')),
    decide(PII.staffId, 'o5', 'REJECTED', '2026-12-02T11:00:00Z', sy('NOT_READY')),
    decide(PII.staffId, 'o5', 'CONFIRMED', '2026-12-02T11:30:00Z', sy('NOT_READY')), // her last word on o5 stands
    decide('usr_secret_2', 'o6', 'CONFIRMED', '2026-12-02T12:00:00Z', sy('SHIPPED')),
    decide('usr_secret_2', 'o7', 'CONFIRMED', '2026-12-03T12:00:00Z', sy('RETURNED')),
    decide('usr_secret_2', 'o8', 'CONFIRMED', '2026-12-03T12:10:00Z', sy('RETURN_REQUESTED')),
  ];

  // ── the money ──
  T.wallet = [
    { id: 'w1', companyId: 'c1', storeId: 'st_sy', store: S1, name: 'صندوق دمشق', currencyCode: 'USD', openingBalance: 100, country: { minorUnit: 2 } },
    { id: 'w2', companyId: 'c1', storeId: 'st_jo', store: S2, name: 'صندوق عمّان', currencyCode: 'JOD', openingBalance: 10.5, country: { minorUnit: 3 } },
    { id: 'wb', companyId: 'c1', storeId: 'st_bench', store: SB, name: 'صندوق التجريب', currencyCode: 'USD', openingBalance: 5000, country: { minorUnit: 2 } },
  ];
  T.walletMovement = [
    { walletId: 'w1', direction: 'IN', amount: 50 },
    { walletId: 'w1', direction: 'OUT', amount: 20 },
    { walletId: 'w2', direction: 'IN', amount: 4.25 },
  ];
  T.expense = [
    { id: 'e1', companyId: 'c1', storeId: 'st_sy', store: S1, category: 'MARKETING', amount: 40, expenseDate: at('2026-12-02T12:00:00Z'), voidedAt: null, walletId: 'w1', wallet: { currencyCode: 'USD' }, title: PII.expenseTitle, notes: PII.expenseTitle },
    { id: 'e2', companyId: 'c1', storeId: 'st_jo', store: S2, category: 'OFFICE', amount: 3.5, expenseDate: at('2026-12-03T12:00:00Z'), voidedAt: null, walletId: 'w2', wallet: { currencyCode: 'JOD' }, title: PII.expenseTitle },
    { id: 'e3', companyId: 'c1', storeId: null, category: 'OTHER', amount: 7, expenseDate: at('2026-12-01T12:00:00Z'), voidedAt: null, walletId: null, wallet: null, title: PII.expenseTitle },
    { id: 'e4', companyId: 'c1', storeId: 'st_sy', store: S1, category: 'SALARIES', amount: 900, expenseDate: at('2026-12-02T12:00:00Z'), voidedAt: at('2026-12-03T00:00:00Z'), walletId: 'w1', wallet: { currencyCode: 'USD' } },
    { id: 'e5', companyId: 'c1', storeId: 'st_bench', store: SB, category: 'MARKETING', amount: 123, expenseDate: at('2026-12-02T12:00:00Z'), voidedAt: null, walletId: 'wb', wallet: { currencyCode: 'USD' } },
    { id: 'e6', companyId: 'c1', storeId: 'st_sy', store: S1, category: 'MARKETING', amount: 55, expenseDate: at('2026-11-30T12:00:00Z'), voidedAt: null, walletId: 'w1', wallet: { currencyCode: 'USD' } },
  ];
  T.dailyClosing = [
    { companyId: 'c1', walletId: 'w1', status: 'APPROVED', date: at('2026-11-30T00:00:00Z'), wallet: T.wallet[0] },
    { companyId: 'c1', walletId: 'w1', status: 'OPEN', date: at('2026-12-02T00:00:00Z'), wallet: T.wallet[0] },
    { companyId: 'c1', walletId: 'wb', status: 'APPROVED', date: at('2026-12-03T00:00:00Z'), wallet: T.wallet[2] },
  ];
}

const RANGE = { from: '2026-12-01', to: '2026-12-03' };
const snapshot = () => readCommandSnapshot({ companyId: 'c1', range: RANGE, now: NOW });

beforeEach(() => {
  seed();
});

// ───────────────────────────────── 1 · the contract ─────────────────────────────────

describe('the envelope Command was promised', () => {
  it('is {system, version, generated_at, range, data} and nothing else, with the seven blocks', async () => {
    const s = await snapshot();
    expect(Object.keys(s)).toEqual(['system', 'version', 'generated_at', 'range', 'data']);
    expect(s.system).toBe('oms');
    expect(s.version).toBe('v1');
    expect(s.generated_at).toBe('2026-12-04T09:00:00+00:00');
    expect(s.range).toEqual(RANGE);
    expect(Object.keys(s.data)).toEqual(['registry', 'orders_daily', 'confirmation_daily', 'delivery', 'finance', 'stock', 'ops']);
    expect(Object.keys(s.data.registry)).toEqual(['countries', 'stores', 'couriers', 'products']);
    expect(Object.keys(s.data.finance)).toEqual(['wallets', 'courier_receivables', 'expenses_daily', 'last_closing_date']);
    expect(Object.keys(s.data.ops)).toEqual(['late_shipments', 'returns_not_received']);
  });

  it('names exactly the keys of each row, in the promised order', async () => {
    const { data } = await snapshot();
    expect(Object.keys(data.registry.stores[0])).toEqual(['id', 'name', 'country', 'currency', 'is_bench']);
    expect(Object.keys(data.registry.products[0])).toEqual(['code', 'name']);
    expect(Object.keys(data.orders_daily[0])).toEqual([
      'date', 'country', 'store', 'product', 'source', 'new', 'confirmed', 'cancelled', 'no_answer', 'shipped', 'delivered', 'returned',
      'revenue', 'cogs', 'shipping_cost', 'cod_fee', 'currency',
    ]);
    expect(Object.keys(data.confirmation_daily[0])).toEqual(['date', 'store', 'role', 'agent_ref', 'pulled', 'confirmed', 'delivered_of_confirmed']);
    expect(Object.keys(data.delivery[0])).toEqual(['courier', 'region', 'shipped', 'delivered', 'returned', 'avg_days', 'fee', 'currency']);
    expect(Object.keys(data.finance.wallets[0])).toEqual(['id', 'name', 'currency', 'balance']);
    expect(Object.keys(data.finance.courier_receivables[0])).toEqual(['courier', 'age_bucket', 'amount', 'currency']);
    expect(Object.keys(data.finance.expenses_daily[0])).toEqual(['date', 'category', 'amount', 'currency']);
    expect(Object.keys(data.stock[0])).toEqual(['product', 'store', 'on_hand', 'avg_daily_out', 'unit_cost', 'currency']);
  });

  it('validates against the schema in contracts/oms-command.v1, and the checker is not vacuous', async () => {
    const schema = JSON.parse(readFileSync(join(process.cwd(), 'contracts', 'oms-command.v1', 'snapshot.schema.json'), 'utf8'));
    const check = (value: unknown) => deepValidate(schema, value, '');
    const s = await snapshot();
    expect(check(s)).toEqual([]);
    const golden = JSON.parse(readFileSync(join(process.cwd(), 'contracts', 'oms-command.v1', 'snapshot.example.json'), 'utf8'));
    expect(check(golden)).toEqual([]);
    // a number where money is a string, a smuggled key, a missing block: each is caught
    const bad = JSON.parse(JSON.stringify(s));
    bad.data.orders_daily[0].revenue = 12;
    expect(check(bad).length).toBeGreaterThan(0);
    const smuggled = JSON.parse(JSON.stringify(s));
    smuggled.data.orders_daily[0].customer_phone = PII.phone;
    expect(check(smuggled).length).toBeGreaterThan(0);
    const missing = JSON.parse(JSON.stringify(s));
    delete missing.data.ops;
    expect(check(missing).length).toBeGreaterThan(0);
  });

  it('is the golden example, byte for byte, for this book', async () => {
    const file = join(process.cwd(), 'contracts', 'oms-command.v1', 'snapshot.example.json');
    const now = JSON.parse(JSON.stringify(await snapshot()));
    // Regenerate on purpose, never by accident: UPDATE_COMMAND_GOLDEN=1 npx vitest run src/lib/v1/the-command-door.test.ts
    if (process.env.UPDATE_COMMAND_GOLDEN) writeFileSync(file, JSON.stringify(now, null, 2) + '\n');
    expect(now).toEqual(JSON.parse(readFileSync(file, 'utf8')));
  });

  it('writes money as a decimal string at the currency’s own places, and dates as ISO days', async () => {
    const { data } = await snapshot();
    for (const row of data.orders_daily) {
      expect(row.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const k of ['revenue', 'cogs', 'shipping_cost'] as const) expect(row[k]).toMatch(/^-?\d+\.\d{2,3}$/);
    }
    // the dinar keeps its three places; the dollar two
    expect(data.orders_daily.find((r) => r.currency === 'JOD')!.revenue).toMatch(/\.\d{3}$/);
    expect(data.orders_daily.find((r) => r.currency === 'USD')!.revenue).toMatch(/\.\d{2}$/);
  });
});

/**
 * `validate` (src/lib/apps/contract.ts) walks an object's properties but not an array's `items`, so a wrong row inside a list would
 * pass it. This adds the walk over every element, at any depth. The test above proves it works: a number planted in a money column
 * of the first row, and a key smuggled into a row, are both caught.
 */
function deepValidate(schema: Row, value: unknown, path: string): string[] {
  return [...validate(schema, value, path), ...elementErrors(schema, value, path)];
}

function elementErrors(schema: Row, value: unknown, path: string): string[] {
  const out: string[] = [];
  if (schema.type === 'array' && Array.isArray(value) && schema.items) {
    value.forEach((el, i) => {
      out.push(...validate(schema.items as Row, el, `${path}[${i}]`), ...elementErrors(schema.items as Row, el, `${path}[${i}]`));
    });
  } else if (schema.type === 'object' && value && typeof value === 'object') {
    for (const [k, sub] of Object.entries((schema.properties ?? {}) as Record<string, Row>)) {
      if (k in (value as object)) out.push(...elementErrors(sub, (value as Row)[k], path ? `${path}.${k}` : k));
    }
  }
  return out;
}

// ───────────────────────────── 2 · the same numbers as the screens ─────────────────────────────

describe('the daily orders add up to the dashboard, store by store', () => {
  const sum = (rows: Row[], key: string) => rows.reduce((n, r) => n + (typeof r[key] === 'number' ? r[key] : Number(r[key])), 0);

  async function compare(storeId: string, window: { startDate: string; endDate: string }) {
    const a = await getCompanyAnalytics({ companyId: 'c1', storeId }, window);
    const { data } = await snapshot();
    const mine = data.orders_daily.filter((r) => r.store === storeId);
    return { a, mine };
  }

  it('Syria: every count and the three money columns equal getCompanyAnalytics for the same days', async () => {
    const { a, mine } = await compare('st_sy', { startDate: RANGE.from, endDate: RANGE.to });
    expect(sum(mine, 'new')).toBe(a.ordersCount.total);
    expect(sum(mine, 'confirmed')).toBe(a.ordersCount.confirmed);
    expect(sum(mine, 'cancelled')).toBe(a.ordersCount.rejected);
    expect(sum(mine, 'no_answer')).toBe(a.ordersCount.noAnswer);
    expect(sum(mine, 'shipped')).toBe(a.ordersCount.shipped);
    expect(sum(mine, 'delivered')).toBe(a.ordersCount.delivered);
    expect(sum(mine, 'revenue')).toBeCloseTo(a.financials.deliveredRevenue, 2);
    expect(sum(mine, 'cogs')).toBeCloseTo(a.financials.costOfGoodsSold, 2);
    expect(sum(mine, 'shipping_cost')).toBeCloseTo(a.financials.shippingCosts, 2);
    // and the hand-counted figures behind them, so a wrong dashboard cannot make a wrong door look right
    expect(a.ordersCount.total).toBe(8); // o1–o8; o11 is superseded, o9/o10 outside the days, the bench is not here
    expect(a.ordersCount.delivered).toBe(2);
    expect(a.financials.deliveredRevenue).toBe(60); // 30 + 30 collected of a 45 partial
  });

  it('Jordan: the same, at three places', async () => {
    const { a, mine } = await compare('st_jo', { startDate: RANGE.from, endDate: RANGE.to });
    expect(sum(mine, 'new')).toBe(a.ordersCount.total);
    expect(sum(mine, 'delivered')).toBe(a.ordersCount.delivered);
    // The dashboard rounds its money to cents; the door keeps the dinar's third place. Equal to within that half-cent, no more.
    const within = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThanOrEqual(0.0051);
    within(sum(mine, 'revenue'), a.financials.deliveredRevenue);
    within(sum(mine, 'cogs'), a.financials.costOfGoodsSold);
    within(sum(mine, 'shipping_cost'), a.financials.shippingCosts);
    expect(mine.map((r) => r.revenue)).toEqual(['15.500', '20.125']);
  });

  it('a partial delivery is delivered, at what was collected', async () => {
    const { data } = await snapshot();
    const day1 = data.orders_daily.filter((r) => r.store === 'st_sy' && r.date === '2026-12-01' && r.source === 'Facebook Ads')[0];
    expect(day1.delivered).toBe(2);
    expect(day1.revenue).toBe('60.00'); // 30 (whole) + 30 (collected on the 45 partial)
    expect(day1.cogs).toBe('25.00');
    expect(day1.shipping_cost).toBe('7.00');
  });

  it('the superseded order, the bench’s orders and the days outside the range are in no row', async () => {
    const { data } = await snapshot();
    expect(sum(data.orders_daily.filter((r) => r.store === 'st_sy'), 'new')).toBe(8);
    expect(data.orders_daily.some((r) => r.store === 'st_bench')).toBe(false);
    expect(JSON.stringify(data.orders_daily)).not.toContain('999');
    expect(data.orders_daily.every((r) => r.date >= RANGE.from && r.date <= RANGE.to)).toBe(true);
  });

  it('the day is the STORE’S day: 21:30 UTC in Amman is already the next morning', async () => {
    h.tables.order.push(order({ id: 'late', storeId: 'st_jo', productId: 'p2', source: 'WhatsApp', createdAt: at('2026-12-03T21:30:00Z') }));
    const { data } = await snapshot();
    // 21:30 UTC = 00:30 on the 4th in Amman: outside the range
    expect(sum(data.orders_daily.filter((r) => r.store === 'st_jo'), 'new')).toBe(2);
    h.tables.order.push(order({ id: 'early', storeId: 'st_jo', productId: 'p2', source: 'WhatsApp', createdAt: at('2026-11-30T21:30:00Z') }));
    const again = await snapshot();
    // 21:30 UTC on the 30th = 00:30 on the 1st in Amman: inside, on the 1st
    const first = again.data.orders_daily.filter((r) => r.store === 'st_jo' && r.date === '2026-12-01');
    expect(sum(first, 'new')).toBe(2);
  });

  it('cod_fee is null: the OMS records no cash-on-delivery fee, and nothing is invented', async () => {
    const { data } = await snapshot();
    expect(data.orders_daily.every((r) => r.cod_fee === null)).toBe(true);
  });
});

describe('the confirmation rows equal the team leader’s end-of-day report', () => {
  it('for each store, day and agent: pulled = claims, confirmed = confirmed', async () => {
    const { data } = await snapshot();
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) {
      const win = dayRange(day, 'Asia/Damascus')!;
      const real = await systemNumbers(h.db as never, { companyId: 'c1', storeId: 'st_sy', start: win.start, end: win.end }, NOW);
      for (const agent of real) {
        const mine = data.confirmation_daily.find((r) => r.date === day && r.store === 'st_sy' && r.agent_ref === agentRef('c1', agent.userId));
        if (agent.claims === 0 && agent.confirmed === 0) {
          expect(mine, `${day} ${agent.userId}`).toBeUndefined();
          continue;
        }
        expect(mine, `${day} ${agent.userId}`).toBeDefined();
        expect(mine!.pulled, `${day} pulled`).toBe(agent.claims);
        expect(mine!.confirmed, `${day} confirmed`).toBe(agent.confirmed);
      }
    }
  });

  it('says the hand-counted rows: one order claimed twice is pulled once, the last decision stands, and the delivery is followed', async () => {
    const { data } = await snapshot();
    const ref1 = agentRef('c1', PII.staffId);
    const ref2 = agentRef('c1', 'usr_secret_2');
    expect(data.confirmation_daily).toEqual([
      { date: '2026-12-01', store: 'st_sy', role: 'CONFIRMATION_AGENT', agent_ref: ref1, pulled: 3, confirmed: 2, delivered_of_confirmed: 2 },
      { date: '2026-12-02', store: 'st_sy', role: 'CONFIRMATION_AGENT', agent_ref: ref1, pulled: 1, confirmed: 1, delivered_of_confirmed: 0 },
      { date: '2026-12-02', store: 'st_sy', role: 'MODERATOR', agent_ref: ref2, pulled: 2, confirmed: 1, delivered_of_confirmed: 0 },
      { date: '2026-12-03', store: 'st_sy', role: 'MODERATOR', agent_ref: ref2, pulled: 0, confirmed: 2, delivered_of_confirmed: 0 },
    ].sort((a, b) => a.date.localeCompare(b.date) || a.agent_ref.localeCompare(b.agent_ref)));
  });

  it('the reference is stable, opaque and not the id', () => {
    expect(agentRef('c1', PII.staffId)).toBe(agentRef('c1', PII.staffId));
    expect(agentRef('c1', PII.staffId)).not.toBe(agentRef('c2', PII.staffId));
    expect(agentRef('c1', PII.staffId)).toMatch(/^ag_[0-9a-f]{16}$/);
    expect(agentRef('c1', PII.staffId)).not.toContain(PII.staffId);
  });
});

describe('the couriers, the wallets, the receivables, the expenses and the ops', () => {
  it('delivery: what became of the parcels that left — and the fee is the profit screen’s «الشحن»', async () => {
    const { data } = await snapshot();
    expect(data.delivery).toEqual([
      { courier: 'ARX', region: 'دمشق', shipped: 4, delivered: 2, returned: 2, avg_days: 1.5, fee: '7.00', currency: 'USD' },
      { courier: 'ARX', region: 'عمّان', shipped: 1, delivered: 1, returned: 0, avg_days: 1, fee: '2.125', currency: 'JOD' },
      { courier: 'LOC', region: 'دمشق', shipped: 1, delivered: 0, returned: 0, avg_days: null, fee: '0.00', currency: 'USD' },
      { courier: 'LOC', region: 'عمّان', shipped: 1, delivered: 1, returned: 0, avg_days: 1, fee: '2.000', currency: 'JOD' },
    ]);
    // the fee column adds back to the daily orders' shipping cost, store by store
    const fee = (cur: string) => data.delivery.filter((d) => d.currency === cur).reduce((n, d) => n + Number(d.fee), 0);
    const ship = (cur: string) => data.orders_daily.filter((d) => d.currency === cur).reduce((n, d) => n + Number(d.shipping_cost), 0);
    expect(fee('USD')).toBeCloseTo(ship('USD'), 2);
    expect(fee('JOD')).toBeCloseTo(ship('JOD'), 3);
  });

  it('wallets: walletBalance of each, the bench’s left out', async () => {
    const { data } = await snapshot();
    expect(data.finance.wallets).toEqual([
      { id: 'w1', name: 'صندوق دمشق', currency: 'USD', balance: '130.00' },
      { id: 'w2', name: 'صندوق عمّان', currency: 'JOD', balance: '14.750' },
    ]);
  });

  it('courier receivables: delivered and not settled, by courier and the returns desk’s age piles', async () => {
    const { data } = await snapshot();
    // The tracking list's COLLECT is «delivered, whole or in part, and not SETTLED» — so a delivered parcel whose settlement was never
    // opened (NOT_APPLICABLE: o9, o10, with no courier) is owed too, as the screen says. The settled ones (old1–6, o13) are not.
    expect(data.finance.courier_receivables).toEqual([
      { courier: 'ARX', age_bucket: '0-1', amount: '15.500', currency: 'JOD' },
      { courier: 'ARX', age_bucket: '0-1', amount: '30.00', currency: 'USD' },
      { courier: 'ARX', age_bucket: '4-7', amount: '30.00', currency: 'USD' },
      { courier: 'none', age_bucket: '0-1', amount: '600.00', currency: 'USD' },
      { courier: 'none', age_bucket: '2-3', amount: '500.00', currency: 'USD' },
    ]);
  });

  it('receivables are exactly the tracking list’s COLLECT chip', () => {
    const f = (shippingStatus: string, settlementStatus: string) => canCollect({ shippingStatus, settlementStatus, daysInTransit: null, late: false });
    expect(f('DELIVERED', 'PENDING')).toBe(true);
    expect(f('PARTIALLY_DELIVERED', 'PENDING')).toBe(true);
    expect(f('DELIVERED', 'SETTLED')).toBe(false);
    expect(f('SHIPPED', 'PENDING')).toBe(false);
  });

  it('expenses: the live ones of the range by their own day; a cancelled one, the bench’s and an earlier day are out', async () => {
    const { data } = await snapshot();
    expect(data.finance.expenses_daily).toEqual([
      { date: '2026-12-01', category: 'OTHER', amount: '7.00', currency: null },
      { date: '2026-12-02', category: 'MARKETING', amount: '40.00', currency: 'USD' },
      { date: '2026-12-03', category: 'OFFICE', amount: '3.500', currency: 'JOD' },
    ]);
    // a storeless expense has no country to name a currency with two countries in the company: said, not guessed
  });

  it('expenses add up to what the profit screen subtracts, for the stores that own them', async () => {
    const { data } = await snapshot();
    const a = await getCompanyAnalytics({ companyId: 'c1', storeId: 'st_sy' }, { startDate: RANGE.from, endDate: RANGE.to });
    // the screen's store figure = this store's own (40) + the storeless one (7) that counts for every store
    expect(a.financials.operationalExpenses).toBe(47);
    const usd = data.finance.expenses_daily.filter((e) => e.currency === 'USD').reduce((n, e) => n + Number(e.amount), 0);
    expect(usd + 7).toBe(a.financials.operationalExpenses);
  });

  it('the last closing is the latest APPROVED one of a real wallet', async () => {
    expect((await snapshot()).data.finance.last_closing_date).toBe('2026-11-30');
    h.tables.dailyClosing = [];
    expect((await snapshot()).data.finance.last_closing_date).toBeNull();
  });

  it('stock: the shelf, the screen’s own rate, and the weighted cost — null where the OMS has none', async () => {
    const { data } = await snapshot();
    expect(data.stock).toEqual([
      // 12 units delivered over the 20 days the delivery record is deep → 0.6 a day; (40×5 + 10×8) ÷ 50 = 5.6
      { product: 'BAL02', store: 'st_jo', on_hand: 25, avg_daily_out: null, unit_cost: '2.500', currency: 'JOD' },
      { product: 'TIN01', store: 'st_sy', on_hand: 50, avg_daily_out: 0.6, unit_cost: '5.60', currency: 'USD' },
    ]);
  });

  it('ops: late parcels as the tracking list counts them, and returns not counted in yet', async () => {
    const { data } = await snapshot();
    // The returns desk's pending tab holds RETURN_STATUSES with no receipt: o7 (returned) and o2 (a partial delivery — the part that
    // came back is still to be counted in). o8 has its receipt.
    expect(data.ops).toEqual({ late_shipments: 1, returns_not_received: 2 });
    // …and that is the tracking list's own badge for the same parcels
    const list = await readTrackingList(h.db as never, {
      companyId: 'c1',
      where: { companyId: 'c1', store: { isTest: false }, shippingStatus: { in: ['SHIPPED', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP', 'FAILED_DELIVERY', 'RETURN_REQUESTED'] } },
      now: NOW,
      task: null,
      courier: null,
      region: null,
      age: null,
      said: null,
      differences: null,
      page: 1,
      limit: 25,
    });
    expect(list.facts.lateCount).toBe(data.ops.late_shipments);
  });

  it('the registry names every store (the bench flagged), the active countries, the couriers and the products once each', async () => {
    const { data } = await snapshot();
    expect(data.registry.stores).toEqual([
      { id: 'st_jo', name: 'متجر الأردن', country: 'JO', currency: 'JOD', is_bench: false },
      { id: 'st_sy', name: 'متجر سوريا', country: 'SY', currency: 'USD', is_bench: false },
      { id: 'st_bench', name: 'منصة تجريب', country: 'SY', currency: 'USD', is_bench: true },
    ]);
    expect(data.registry.countries.map((c) => c.code)).toEqual(['JO', 'SY']);
    expect(data.registry.couriers).toEqual([{ code: 'ARX', name: 'أرامكس' }, { code: 'LOC', name: 'توصيل محلي' }]);
    expect(data.registry.products).toEqual([{ code: 'BAL02', name: 'منتج البلسم' }, { code: 'TIN01', name: 'منتج الطنين' }]);
  });

  it('an empty company answers empty blocks, not an error', async () => {
    for (const k of Object.keys(h.tables)) h.tables[k] = [];
    const s = await snapshot();
    expect(s.data.orders_daily).toEqual([]);
    expect(s.data.finance).toEqual({ wallets: [], courier_receivables: [], expenses_daily: [], last_closing_date: null });
    expect(s.data.ops).toEqual({ late_shipments: 0, returns_not_received: 0 });
  });
});

// ───────────────────────────────── 3 · no customer, no person ─────────────────────────────────

describe('no customer name, phone, address, no order id or number, no staff name or id', () => {
  const FORBIDDEN_KEY = /phone|address|e-?mail|customer|order_?(id|number)|orderNumber|full_?name|user_?(id|name)|staff|agent_?(name|id)\b|note|title|secret|credential|token|password|merchant|tracking/i;

  function keysOf(v: unknown, path = 'root', out: string[] = []): string[] {
    if (Array.isArray(v)) v.forEach((x, i) => keysOf(x, `${path}[${i}]`, out));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (out.push(`${path}.${k}`), keysOf(x, `${path}.${k}`, out));
    return out;
  }

  it('the answer carries none of the values planted in the book', async () => {
    const text = JSON.stringify(await snapshot());
    for (const [name, value] of Object.entries(PII)) expect(text, name).not.toContain(value);
    expect(text).not.toMatch(/ord_secret|usr_secret|@example\.test/);
  });

  it('and no key in it could hold one', async () => {
    const keys = keysOf(await snapshot());
    expect(keys.filter((k) => FORBIDDEN_KEY.test(k.split('.').pop()!))).toEqual([]);
    // `name` appears only where a thing of the company is named: a store, a country, a courier, a product, a wallet
    const names = keys.filter((k) => k.endsWith('.name')).map((k) => k.replace(/\[\d+\]/g, '[]'));
    expect([...new Set(names)].sort()).toEqual([
      'root.data.finance.wallets[].name',
      'root.data.registry.countries[].name',
      'root.data.registry.couriers[].name',
      'root.data.registry.products[].name',
      'root.data.registry.stores[].name',
    ]);
  });

  it('and the readers never SELECT a customer, an address, a number, a person or a secret — proved on the real calls', async () => {
    await snapshot();
    const names = (s: unknown, out: string[] = []): string[] => {
      if (s && typeof s === 'object') for (const [k, v] of Object.entries(s)) (out.push(k), names((v as Row)?.select ?? v, out));
      return out;
    };
    expect(h.calls.length).toBeGreaterThan(10);
    // no `include` anywhere: an include reads whole rows of the related table
    expect(h.calls.filter((c) => 'include' in c.args)).toEqual([]);
    const FORBIDDEN_COLUMN = /^(customer|customerId|fullName|phone|rawPhone|altPhone|address|deliveryAddress|email|orderNumber|merchantRef|trackingNumber|internalNotes|customerNotes|notes|title|apiCredentials|apiConfig|password|passwordHash|tokenHash)$/;
    for (const c of h.calls) {
      if (!c.args.select) continue;
      expect(names(c.args.select).filter((n) => FORBIDDEN_COLUMN.test(n)), `${c.table}.${c.method}`).toEqual([]);
    }
    // a person is read for one thing: the account's role word. Never a name or an e-mail.
    for (const c of h.calls.filter((x) => x.table === 'user')) expect(Object.keys(c.args.select).sort()).toEqual(['id', 'role']);
    // a courier row is read for its code and name — its credentials are never selected
    for (const c of h.calls.filter((x) => x.table === 'deliveryProvider')) {
      expect(Object.keys(c.args.select).every((k) => ['id', 'code', 'name'].includes(k))).toBe(true);
    }
  });

  it('a row with no select would have leaked — so the proof above is not vacuous', async () => {
    // the in-memory book honours `select`; with it ignored the customer fields ARE in the rows
    const row = h.tables.order[0];
    expect(JSON.stringify(row)).toContain(PII.phone);
  });
});

// ───────────────────────────────── 4 · the guard: scope, range, allowance ─────────────────────────────────

describe('the door: who may call and what may be asked', () => {
  const BEARER = 'zk1_command_test_token_value';
  const tokenRow = (over: Row = {}) => ({
    id: `tok_${Math.random().toString(36).slice(2)}`,
    companyId: 'c1',
    system: 'command',
    scopes: JSON.stringify(COMMAND_SCOPES),
    rateLimitPerMin: 30,
    expiresAt: new Date(NOW.getTime() + 86_400_000 * 30),
    revokedAt: null,
    lastUsedAt: new Date(),
    countryId: null,
    storeId: null,
    tokenHash: hashToken(BEARER),
    ...over,
  });
  const call = (qs = 'from=2026-12-01&to=2026-12-03', headers: Record<string, string> = { authorization: `Bearer ${BEARER}` }) =>
    getSnapshot(new Request(`https://oms.test/api/v1/command/snapshot?${qs}`, { headers }));

  beforeEach(() => {
    h.tables.systemToken = [tokenRow()];
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEachRestore();

  it('the Command key reads the snapshot: 200, the envelope, and the request id echoed', async () => {
    const res = await call('from=2026-12-01&to=2026-12-03', { authorization: `Bearer ${BEARER}`, 'x-request-id': 'cmd_probe_1' });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Request-Id')).toBe('cmd_probe_1');
    const body = await res.json();
    expect(Object.keys(body)).toEqual(['system', 'version', 'generated_at', 'range', 'data']);
  });

  it('no token is 401 in the door’s envelope and nothing is read', async () => {
    h.calls.length = 0;
    const res = await call('from=2026-12-01&to=2026-12-03', {});
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe('TOKEN_MISSING');
    expect(h.calls.filter((c) => c.table !== 'systemToken')).toEqual([]);
  });

  it('revoked, expired and unknown are the same 401', async () => {
    const answers: string[] = [];
    for (const row of [tokenRow({ revokedAt: new Date() }), tokenRow({ expiresAt: new Date(NOW.getTime() - 1000) }), null]) {
      h.tables.systemToken = row ? [row] : [];
      const res = await call();
      expect(res.status).toBe(401);
      answers.push(JSON.stringify((await res.json()).error));
    }
    expect(new Set(answers).size).toBe(1);
  });

  it('a key of any other system is 403 SCOPE_MISSING naming command.read', async () => {
    for (const [system, scopes] of [['replies', REPLIES_SCOPES], ['mediabuyer', MEDIABUYER_SCOPES], ['landing', LANDING_SCOPES]] as const) {
      h.tables.systemToken = [tokenRow({ system, scopes: JSON.stringify(scopes) })];
      const res = await call();
      expect(res.status, system).toBe(403);
      const body = await res.json();
      expect(body.error.code).toBe('SCOPE_MISSING');
      expect(body.error.details).toEqual({ required: 'command.read' });
    }
  });

  it('and the Command key reads NOTHING else: the other doors answer it 403', async () => {
    const { requireSystemToken } = await import('./system-token');
    h.tables.systemToken = [tokenRow()];
    for (const scope of V1_SCOPES.filter((s) => s !== 'command.read')) {
      await expect(
        requireSystemToken(new Request('https://oms.test/api/v1/products', { headers: { authorization: `Bearer ${BEARER}` } }), scope)
      ).rejects.toMatchObject({ status: 403, code: 'SCOPE_MISSING' });
    }
    expect(COMMAND_SCOPES).toEqual(['command.read']);
  });

  it('the older keys gain nothing: no other system starts with command.read', () => {
    for (const scopes of [REPLIES_SCOPES, MEDIABUYER_SCOPES, LANDING_SCOPES]) expect(scopes).not.toContain('command.read');
    expect(V1_SYSTEMS.filter((s) => (s.scopes as readonly string[]).includes('command.read')).map((s) => s.key)).toEqual(['command']);
  });

  it('a key bound to one country or one store is refused: Command reads the whole company', async () => {
    for (const bound of [{ countryId: 'country_1' }, { storeId: 'st_sy', countryId: 'country_1' }]) {
      h.tables.systemToken = [tokenRow(bound)];
      const res = await call();
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe('SCOPE_MISSING');
    }
  });

  it('over its allowance is 429 with Retry-After', async () => {
    h.tables.systemToken = [tokenRow({ id: 'tok_one_a_minute', rateLimitPerMin: 1 })];
    expect((await call()).status).toBe(200);
    const second = await call();
    expect(second.status).toBe(429);
    expect(second.headers.get('Retry-After')).toMatch(/^\d+$/);
    expect((await second.json()).error.code).toBe('RATE_LIMITED');
  });

  it('the company is the token’s: a company in the query is not read, and the book of another company is not seen', async () => {
    h.tables.order.push(order({ id: 'foreign', companyId: 'c2', storeId: 'st_sy', createdAt: at('2026-12-02T12:00:00Z') }));
    const res = await call('from=2026-12-01&to=2026-12-03&companyId=c2');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.orders_daily.reduce((n: number, r: Row) => n + r.new, 0)).toBe(10); // 8 Syria + 2 Jordan, not the foreign one
  });

  describe('the range', () => {
    const refused = async (qs: string, field: string) => {
      const res = await call(qs);
      expect(res.status, qs).toBe(400);
      const body = await res.json();
      expect(body.error.code).toBe('VALIDATION_FAILED');
      expect(body.error.details.field).toBe(field);
      return body;
    };

    it('is required, and each end is a real day', async () => {
      await refused('', 'from');
      await refused('from=2026-12-01', 'to');
      await refused('to=2026-12-03', 'from');
      await refused('from=2026-12-1&to=2026-12-03', 'from');
      await refused('from=2026-02-30&to=2026-03-03', 'from');
      await refused('from=2026-12-01&to=tomorrow', 'to');
    });

    it('may not run backwards', async () => {
      await refused('from=2026-12-03&to=2026-12-01', 'to');
    });

    it('is capped at 100 days, both ends counted — 100 is answered, 101 is refused', async () => {
      expect(COMMAND_MAX_DAYS).toBe(100);
      expect((await call('from=2026-01-01&to=2026-04-10')).status).toBe(200); // 100 days
      const body = await refused('from=2026-01-01&to=2026-04-11', 'to'); // 101 days
      expect(body.error.details.max_days).toBe(100);
    });

    it('a one-day range is one day', () => {
      expect(readCommandRange('2026-12-01', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    });

    it('a refusal never echoes what was typed', async () => {
      const res = await call('from=0936654998&to=2026-12-03');
      expect(JSON.stringify(await res.json())).not.toContain('0936654998');
    });
  });

  it('a failure inside is a bare 500 INTERNAL that carries no message', async () => {
    const real = h.db.store.findMany;
    h.db.store.findMany = vi.fn(async () => {
      throw new Error('relation "stores" does not exist at /srv/app/secret/path');
    });
    const res = await call();
    h.db.store.findMany = real;
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toMatch(/relation|srv|secret/);
  });
});

function afterEachRestore() {
  // the fake clock is restored after every test of the block
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).afterEach?.(() => vi.useRealTimers());
}

describe('whoever makes the key must hold what it opens', () => {
  it('a person who sees none of it cannot make it, and is told which key they lack first', () => {
    const none = { id: 'u', companyId: 'c1', role: 'AGENT', permissions: [] } as unknown as SessionUser;
    expect(keyScopeLacks(none, 'command.read')).toBe('orders.view');
  });
});

// ───────────────────────────────── 5 · read only, no model, no call out ─────────────────────────────────

describe('read only, no model, no call out — swept over every file of the door', () => {
  const ROOT = process.cwd();
  const rel = (p: string) => relative(ROOT, p).split(sep).join('/');
  const files = (): string[] => {
    const out: string[] = [join(ROOT, 'src/app/api/v1/command/snapshot/route.ts')];
    for (const name of readdirSync(join(ROOT, 'src/lib/v1'))) {
      if (/^command.*\.ts$/.test(name) && !/\.test\./.test(name)) out.push(join(ROOT, 'src/lib/v1', name));
    }
    return out;
  };
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  it('found the files, so the sweep is not over nothing', () => {
    expect(files().map(rel).sort()).toEqual([
      'src/app/api/v1/command/snapshot/route.ts',
      'src/lib/v1/command-money.ts',
      'src/lib/v1/command-orders.ts',
      'src/lib/v1/command-people.ts',
      'src/lib/v1/command.ts',
    ]);
    expect(statSync(files()[0]).isFile()).toBe(true);
  });

  it('only GET: the route exports no other verb', () => {
    const route = strip(readFileSync(files()[0], 'utf8'));
    expect([...route.matchAll(/export\s+async\s+function\s+(\w+)/g)].map((m) => m[1])).toEqual(['GET']);
  });

  it('nothing writes: no create, update, upsert, delete, raw SQL or transaction', () => {
    for (const f of files()) {
      expect(strip(readFileSync(f, 'utf8')), rel(f)).not.toMatch(
        /\b(db|tx)\.\w+\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(|\$executeRaw|\$queryRaw|\$transaction|emitAppEvent|logAudit|notify\(/
      );
    }
  });

  it('nothing reaches a model, and nothing is called out to: no AI layer, no fetch, no other system', () => {
    for (const f of files()) {
      const src = strip(readFileSync(f, 'utf8'));
      expect(src, rel(f)).not.toMatch(/aiChat|ai-provider|ai-prompts|openrouter|OPENROUTER|localOnly/i);
      expect(src, rel(f)).not.toMatch(/(?:^|[^.\w])fetch\s*\(|XMLHttpRequest|https?:\/\//);
    }
  });

  it('the handler proves the key FIRST, for the one scope, with the door’s own shape', () => {
    const route = strip(readFileSync(files()[0], 'utf8'));
    expect(route).toMatch(/requireSystemToken\(\s*req\s*,\s*'command\.read'\s*\)/);
    const guard = route.indexOf('requireSystemToken(');
    expect(guard).toBeGreaterThan(-1);
    expect(route.slice(0, guard)).not.toMatch(/\bdb\./);
    // the company comes from the token and from nowhere else
    expect(route).toMatch(/caller\.companyId/);
    expect(route).not.toMatch(/searchParams\.get\(\s*'company/i);
  });

  it('no figure of its own: every status list, the revenue rule and the expense rule are the shared ones', () => {
    const orders = strip(readFileSync(join(ROOT, 'src/lib/v1/command-orders.ts'), 'utf8'));
    for (const shared of ['DELIVERED_SHIPPING', 'SHIPPING_GONE', 'RETURNED_SHIPPING', 'CONFIRMATION_REFUSED', 'revenueOf', 'notSuperseded', 'profitWindow', 'localDay']) {
      expect(orders, shared).toContain(shared);
    }
    // …and not a status written out by hand
    expect(orders).not.toMatch(/'(DELIVERED|SHIPPED|OUT_FOR_DELIVERY|FAILED_DELIVERY|RETURN_REQUESTED|RETURNED)'/);
    const money = strip(readFileSync(join(ROOT, 'src/lib/v1/command-money.ts'), 'utf8'));
    for (const shared of ['expensesOf', 'walletBalance', 'revenueOf', 'transitOf', 'RETURN_STATUSES', 'stockHealth', 'productCosts', 'reservedForProducts', 'realStoresOnly']) {
      expect(money, shared).toContain(shared);
    }
    // no money arithmetic of its own beyond adding rows up and printing them at the currency's places
    expect(`${orders}\n${money}`).not.toMatch(/computeCod|codForOrder|allocateDiscount|calculateRealProfit/);
  });

  it('the money is printed through the door’s one formatter, never toFixed(2) of its own', () => {
    for (const f of files()) expect(strip(readFileSync(f, 'utf8')), rel(f)).not.toMatch(/\.toFixed\(\s*2\s*\)/);
    expect(amountString(2.555, 3)).toBe('2.555');
  });
});
