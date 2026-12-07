/**
 * npx tsx scripts/offers-fold-gifts.ts            ← تجربة: تطبع القائمة ولا تكتب شيئاً
 * npx tsx scripts/offers-fold-gifts.ts --apply    ← تطبيق (بقرار المنسّق بعد الدمج والنشر — لا يُشغَّل من الـPR)
 *
 * الهدية كلام تسويقي (7/12): كل عرض فيه freeQuantity > 0 يصير quantity = quantity + freeQuantity و freeQuantity = 0.
 * التفاصيل والضمانات في scripts/offers-fold/fold.ts.
 */
import { db } from '../src/lib/db';
import { foldGiftOffers } from './offers-fold/fold';

async function main() {
  // The warnings (a name that still says «مجاناً») are expected and printed; they are not a failure.
  await foldGiftOffers({ db, log: (l) => console.log(l) }, { apply: process.argv.includes('--apply') });
  await db.$disconnect();
}

main().catch(async (e) => {
  console.error('❌', e instanceof Error ? e.message : e);
  await db.$disconnect().catch(() => undefined);
  process.exit(1);
});
