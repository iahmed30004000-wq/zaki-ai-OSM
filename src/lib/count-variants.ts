import { Prisma } from '@prisma/client';
import type { db } from './db';
import { moveCounts } from './piece-correction/stock';
import { heldOfVariants, parseVariantOptions } from './product-variants';
import { StockCountRefused, openCount, recordAnswers, submitCount, voidCount } from './stock-counts';
import { VARIANT_LINE_AR, checkLineShapes, namesVariants, type Fail, type VariantQty } from './variant-lines';
import { VARIANT_MOVE, lockVariants } from './variant-stock';
import type { WarehouseRef } from './warehouse-intake';

type Tx = Prisma.TransactionClient | typeof db;

/**
 * «جرد مخزون» ASKS EACH COLOUR (the owner, 20/12: «نفس الالية… احدد منتج فيه متغيرات تظهرلي بخانة الجرد»).
 *
 * The quick count of a product with colours took ONE number: it corrected the product's total and left every colour's count
 * where it was. Now the count of such a product names its colours — every one of them, a zero included — and their sum IS the
 * counted quantity.
 *
 *   A store placed in warehouses   a match is a match of the total AND of every colour. A difference is never written by the
 *                                  counter (his rule of 20/11, and «بموافقة شخص تاني» of 20/12): a count sheet of that one
 *                                  product opens already filled and submitted (`sendToSecondHand`), and a second person decides
 *                                  it on «الجرد». No rule of the sheet is written again here — it is `stock-counts.ts`'s.
 *   Any other store                the total and the colours are corrected in ONE transaction (`correctColours`), on the basis
 *                                  that store's count has always had: what is AVAILABLE, without what open orders hold.
 *
 * A PRODUCT WITHOUT OPTIONS IS UNTOUCHED: nothing is read or written here for it. NO MONEY is read or written here.
 */

const fail: Fail = (code, errorAr, extra) => {
  throw new StockCountRefused(code, errorAr ?? VARIANT_LINE_AR[code], extra ?? {});
};

/** One product's sheet: a person is waiting at the window, so each step gives up well before the sheet screen's own ceiling. */
const SHEET_TX = { timeout: 12_000, maxWait: 5_000 } as const;

export interface CountedVariant {
  variantId: string;
  label: string;
  counted: number;
}

/**
 * The colours a count asks about: every one on sale, and one that was switched off while pieces of it are still on the books —
 * they are in the product's total, so a count that did not ask about them would write them off. None = the product has no colour
 * on sale, and is counted with one number like any other.
 */
export async function countableVariants(client: Tx, companyId: string, productId: string): Promise<{ id: string; label: string }[]> {
  const rows = await client.productVariant.findMany({
    where: { companyId, productId, OR: [{ status: 'ACTIVE' }, { onHand: { not: 0 } }] },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: { id: true, label: true, status: true },
  });
  return rows.some((r) => r.status === 'ACTIVE') ? rows.map(({ id, label }) => ({ id, label })) : [];
}

/** What this count says of the product's colours, checked — an empty list for a product that has none. Writes nothing. */
export async function countedVariants(
  client: Tx,
  p: { companyId: string; product: { id: string; name: string; variantOptions?: string | null }; counted: number; variants?: readonly VariantQty[] | null }
): Promise<CountedVariant[]> {
  const named = p.variants ?? [];
  const asked = parseVariantOptions(p.product.variantOptions).length === 0 ? [] : await countableVariants(client, p.companyId, p.product.id);
  if (asked.length === 0) {
    if (named.length > 0) fail('VARIANTS_NOT_ALLOWED', `«${p.product.name}» ما إله ألوان أو مقاسات شغّالة. حدّث الصفحة.`);
    return [];
  }
  const line = { productId: p.product.id, quantity: p.counted, variants: named };
  // A page opened before the table existed sends one number and no colours: the refusal also tells her how to get the table.
  if (!namesVariants(line)) fail('VARIANTS_REQUIRED', `«${p.product.name}» إله ألوان أو مقاسات: اكتب كم عدّيت من كل واحد. إذا ما بيّن الجدول، حدّث الصفحة.`);
  checkLineShapes([line], fail);
  const typed = new Map(named.map((v) => [v.variantId, v.quantity]));
  if (named.some((v) => !asked.some((a) => a.id === v.variantId))) fail('VARIANT_NOT_FOUND', `في لون مش من ألوان «${p.product.name}». حدّث الصفحة.`);
  // «ما عدّيته» is not «صفر»: a colour left out would be written off (or left wrong) without anybody having looked.
  const missing = asked.filter((a) => !typed.has(a.id));
  if (missing.length > 0) {
    fail('VARIANTS_REQUIRED', `ما انعدّ: ${missing.slice(0, 5).map((m) => `«${m.label}»`).join('، ')}. اكتب عدد كل لون، ولو صفر. إذا مش مبيّن عندك، حدّث الصفحة.`);
  }
  return asked.map((a) => ({ variantId: a.id, label: a.label, counted: typed.get(a.id)! }));
}

export interface ColourCorrection extends CountedVariant {
  /** Its available before the count: its own count less what open orders hold of it. */
  available: number;
}

/**
 * A STORE THAT IS NOT PLACED: each colour's count becomes what was counted plus what open orders hold of it — so its available
 * is the number that was typed, as the product's is. Runs inside the count's transaction, after the batches (the combination
 * rows are locked last). Returns only the colours whose count moved.
 */
export async function correctColours(
  tx: Tx,
  p: { companyId: string; storeId: string; userId: string; productId: string; lines: readonly CountedVariant[]; reason: string }
): Promise<ColourCorrection[]> {
  if (p.lines.length === 0) return [];
  const ids = p.lines.map((l) => l.variantId);
  await lockVariants(tx, ids);
  const rows = await tx.productVariant.findMany({ where: { companyId: p.companyId, productId: p.productId, id: { in: ids } }, select: { id: true, onHand: true } });
  const held = await heldOfVariants(tx, { companyId: p.companyId, productId: p.productId, variantIds: ids, storeId: p.storeId });
  const onHand = new Map(rows.map((r) => [r.id, r.onHand]));
  const moved = p.lines
    .map((l) => ({ ...l, available: (onHand.get(l.variantId) ?? 0) - (held.get(l.variantId) ?? 0) }))
    .filter((l) => l.counted !== l.available);
  await moveCounts(
    tx,
    { companyId: p.companyId, storeId: p.storeId, userId: p.userId, orderId: null },
    moved.map((l) => ({ variantId: l.variantId, delta: l.counted - l.available })),
    VARIANT_MOVE.COUNT,
    p.reason
  );
  return moved;
}

/** «أسود 10 ← 12 · كحلي 4 ← 0» — how many colours a sentence names before it only counts the rest. */
const NAMED = 20;
export function correctionsAr(moved: readonly ColourCorrection[]): string {
  const said = moved.slice(0, NAMED).map((m) => `${m.label} من ${m.available} إلى ${m.counted}`);
  return `${said.join(' · ')}${moved.length > NAMED ? ` · و${moved.length - NAMED} غيرهم` : ''}`;
}

/**
 * A PLACED STORE'S DIFFERENCE GOES TO A SECOND PERSON: the sheet of this one product in this one warehouse, opened, answered and
 * submitted by the counter — who therefore cannot approve it.
 *
 * THREE TRANSACTIONS, as the sheet's own screen makes them. Opening holds the warehouse's row against every receipt and transfer, so
 * it commits alone (writing the colours under that lock could also wait on a delivery that waits on the warehouse). The submit asks
 * for one snapshot (REPEATABLE READ), and a snapshot taken while the opening still waits for a receipt already under way would
 * freeze an expected figure from before it; once the opening commits, the warehouse stands still.
 *
 * Figures that could not be written: the empty sheet is voided, so it does not hold the warehouse. A submit that does not go
 * through: the sheet stays open with her figures on it and she is told to press «سلّم الجرد» there (`submitted: false`). Nothing is
 * written to the stock either way.
 */
export async function sendToSecondHand(
  client: typeof db,
  p: {
    companyId: string;
    storeId: string;
    userId: string;
    warehouseId: string;
    productId: string;
    counted: number;
    lines: readonly CountedVariant[];
    reason: string;
    mayUse: (w: WarehouseRef) => Promise<boolean>;
  }
): Promise<{ countId: string; submitted: boolean }> {
  const who = { companyId: p.companyId, storeId: p.storeId, mayUse: p.mayUse };
  const { id: countId } = await client.$transaction(
    (tx) => openCount(tx, { ...who, openedById: p.userId, body: { warehouseId: p.warehouseId, productIds: [p.productId], note: p.reason } }),
    SHEET_TX
  );
  try {
    await client.$transaction(
      (tx) =>
        recordAnswers(tx, {
          ...who,
          countId,
          countedById: p.userId,
          body: { lines: [{ productId: p.productId, counted: p.counted, variants: p.lines.map((l) => ({ variantId: l.variantId, quantity: l.counted })) }] },
        }),
      SHEET_TX
    );
  } catch (e) {
    await client
      .$transaction((tx) => voidCount(tx, { ...who, countId, userId: p.userId, mayDecide: false, body: { reason: 'الجرد السريع ما قدر يكتب الأعداد على الورقة' } }), SHEET_TX)
      .catch((v) => console.error('A quick count could not void its empty sheet:', v instanceof Error ? v.name : 'unknown'));
    throw e;
  }
  // A snapshot can lose to a delivery of the same moment: asked once more. The sheet's own refusal would only be refused again.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await client.$transaction((tx) => submitCount(tx, { ...who, countId, userId: p.userId }), {
        ...SHEET_TX,
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      });
      return { countId, submitted: true };
    } catch (e) {
      console.error('A quick count opened its sheet and could not submit it:', e instanceof Error ? e.name : 'unknown');
      if (e instanceof StockCountRefused) break;
    }
  }
  return { countId, submitted: false };
}

/** What the counter is told: never by how much — the sheet is blind, and she is its counter. */
export function waitsForSecondHandAr(warehouseName: string, submitted: boolean): string {
  return submitted
    ? `طلع فرق بمخزن «${warehouseName}». انفتحت ورقة جرد بالأعداد اللي كتبتها، وعم تستنى اعتماد شخص تاني من شاشة «الجرد». لحد ما تنعتمد ما بينكتب شي، والمخزن ما بيستلم ولا بيبعت بضاعة باليد.`
    : `طلع فرق بمخزن «${warehouseName}»، وانكتبت أعدادك على ورقة جرد بس ما انسلّمت. افتح شاشة «الجرد» واضغط «سلّم الجرد» على الورقة.`;
}

/** The counter may adjust but may not open a sheet: the difference is said, without a figure, and nothing is written. */
export const DIFFERENCE_NEEDS_COUNT_KEY_AR = (warehouseName: string) =>
  `طلع فرق بمخزن «${warehouseName}»، وما انكتب شي. الفرق بدّو ورقة جرد، وما عندك صلاحية «جرد مخزن بورقة جرد». اطلبها من المدير أو خلّي حدا معه ياها يعدّ.`;
