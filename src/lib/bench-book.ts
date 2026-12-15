import { db } from './db';
import { updateCompanySettings } from './company-settings';
import { parseBenchRules, storedBenchRules, type BenchRules } from './bench-verdict';
import { BenchRefused, isLive, storedSpend, type BenchSpendEntry } from './bench-spend';
import { moneyModeOf } from './erp/money-mode';
import { decimalText } from './erp/expense-money';
import { recordErpEvent } from './erp/outbox';

/**
 * WHERE THE BENCH'S RULES AND HAND-WRITTEN SPEND ARE KEPT — no new table.
 *
 * Two keys of the company's settings document (`Company.settings`), the
 * same home as the performance bars (performance-settings.ts):
 *   · `benchRules` — { [productId]: BenchRules }, only the products whose
 *     owner changed a default; a product with no entry reads the defaults.
 *   · `benchSpend` — { [productId]: BenchSpendEntry[] }, voided entries kept.
 * Each save changes ONLY its own key, under the row lock
 * `updateCompanySettings` takes, so a rules save and a spend save at the same
 * moment cannot write each other's old copy back.
 *
 * Why not a table: a bench runs a handful of products for a few days each,
 * and a migration is a deploy step the owner has to watch. If the media
 * buyer's ad-spend table later feeds the bench, the hand-written spend can
 * move into it then.
 */

const RULES_KEY = 'benchRules';
const SPEND_KEY = 'benchSpend';

export interface BenchBook {
  rulesOf: (productId: string) => { rules: BenchRules; custom: boolean };
  spendOf: (productId: string) => BenchSpendEntry[];
}

export function bookFrom(settings: string | null | undefined): BenchBook {
  let all: Record<string, unknown> = {};
  try {
    all = settings ? JSON.parse(settings) : {};
  } catch {
    // A broken document must not take the bench down: defaults, no spend.
    all = {};
  }
  const rules = (all[RULES_KEY] ?? {}) as Record<string, unknown>;
  const spend = (all[SPEND_KEY] ?? {}) as Record<string, unknown>;
  return {
    rulesOf: (id) => (rules[id] ? { rules: storedBenchRules(rules[id]), custom: true } : { rules: storedBenchRules(null), custom: false }),
    spendOf: (id) => storedSpend(spend[id]),
  };
}

export async function readBenchBook(companyId: string): Promise<BenchBook> {
  const company = await db.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  return bookFrom(company?.settings);
}

/**
 * A product of a BENCH store of this company, with the store's money and day.
 * Anything else is refused: these keys write about test products only.
 */
export async function benchProduct(companyId: string, productId: unknown) {
  if (typeof productId !== 'string' || !productId) throw new BenchRefused('اختار منتج.');
  const product = await db.product.findFirst({
    where: { id: productId, companyId, store: { isTest: true } },
    select: {
      id: true,
      name: true,
      storeId: true,
      store: { select: { countryId: true, country: { select: { currencyCode: true, minorUnit: true, timezone: true } } } },
    },
  });
  if (!product?.store) throw new BenchRefused('هالمنتج مش على منصّة التجريب.');
  return { id: product.id, name: product.name, storeId: product.storeId as string, countryId: product.store.countryId, ...product.store.country };
}

/** Save one product's rules (null = back to the defaults). Refuses with every problem in one sentence list. */
export async function saveBenchRules(companyId: string, productId: string, raw: unknown): Promise<BenchRules | null> {
  if (raw === null) {
    await updateCompanySettings<Record<string, BenchRules>>(companyId, RULES_KEY, (cur) => {
      const next = { ...(cur ?? {}) };
      delete next[productId];
      return Object.keys(next).length ? next : undefined;
    });
    return null;
  }
  const { rules, errors } = parseBenchRules(raw);
  if (errors.length) throw new BenchRefused(errors.join(' '));
  await updateCompanySettings<Record<string, BenchRules>>(companyId, RULES_KEY, (cur) => ({ ...(cur ?? {}), [productId]: rules }));
  return rules;
}

/** What a hand-written spend needs to be announced to the ERP (S29): where it was spent and in which money. */
export interface BenchSpendAnnounce {
  storeId: string;
  countryId: string;
  currencyCode: string;
  minorUnit: number;
}

/**
 * Change one product's spend list under the lock; `change` throws BenchRefused to refuse.
 *
 * S29: with `announce` given and the country's money mode SHADOW or ON, every NEW live entry the change wrote (a spend, or the corrected entry of a correction) also writes an
 * `ads.manual_spend` fact to the outbox, in the same transaction as the save — the spend and its announcement stand or fall together. A void adds no entry and says nothing
 * (the contract has no «cancelled spend»: BACKLOG). With the mode OFF, or no `announce`, this is exactly what it was.
 */
export async function changeBenchSpend(
  companyId: string,
  productId: string,
  change: (list: BenchSpendEntry[]) => BenchSpendEntry[],
  announce?: BenchSpendAnnounce
): Promise<BenchSpendEntry[]> {
  let out: BenchSpendEntry[] = [];
  let added: BenchSpendEntry[] = [];
  const mode = announce ? await moneyModeOf(db, announce.countryId) : 'OFF';
  await updateCompanySettings<Record<string, unknown>>(
    companyId,
    SPEND_KEY,
    (cur) => {
      const before = storedSpend((cur ?? {})[productId]);
      out = change(before);
      added = out.filter((e) => isLive(e) && !before.some((b) => b.id === e.id));
      return { ...(cur ?? {}), [productId]: out };
    },
    announce && mode !== 'OFF'
      ? async (tx) => {
          for (const e of added) {
            await recordErpEvent(tx, {
              companyId,
              type: 'ads.manual_spend',
              data: { entry_id: e.id, store_id: announce.storeId, product_id: productId, day: e.day, amount: decimalText(e.amount, announce.minorUnit), currency: announce.currencyCode.trim().toUpperCase() },
              key: `${companyId}:ads.manual_spend:${e.id}`,
            });
          }
        }
      : undefined
  );
  return out;
}
