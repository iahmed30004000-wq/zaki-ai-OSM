import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { inStore } from '@/lib/store-filter';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { readMovementOwner } from '@/lib/movement-owner';
import { OWNER_FIX_AR, REVERSAL_HAS_OWNER_AR, ownerWarningAr } from '@/lib/reversal-owner';
import { readReversalOwnerSwitch } from '@/lib/reversal-owner-switch';

/**
 * GET /api/finance/wallets/:id/movements/owner?movementId=… — WHAT A MOVEMENT BELONGS TO, for the «قيد عكسي» dialog (F-27, A-074).
 *
 * Read-only. The answer is `{ owner, refusedAr }`:
 *   • `owner` — null for a movement no ledger owns the way the reversal would leave behind (a hand row, an expense, a transfer, a
 *     partner's draw…); else its kind, the warning (what will NOT be undone, with the owner's own reference and numbers) and the fix.
 *   • `refusedAr` — the refusal sentence when the company switch «قيد عكسي ما بيقبل حركة إلها صاحب» is ON and the movement has an
 *     owner (the reversal door would answer 409 `REVERSAL_HAS_OWNER`); null otherwise. The door itself decides again at the press.
 *
 * Gated exactly like the movements list it sits under: the cash box's view key (`finance.cashbox_view`), the wallet of the current
 * store, the movement of that wallet. Order NUMBERS, a statement reference, a period and a count: no customer, no amount beyond the row's own.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { companyId, storeId } = await requireContext();
    await requirePermission('finance.cashbox_view');

    const movementId = new URL(req.url).searchParams.get('movementId') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(movementId)) {
      return NextResponse.json({ error: 'الحركة غير موجودة' }, { status: 404 });
    }

    const wallet = await db.wallet.findFirst({ where: { id, ...inStore(companyId, storeId) }, select: { id: true } });
    if (!wallet) return NextResponse.json({ error: 'المحفظة غير موجودة' }, { status: 404 });

    const movement = await db.walletMovement.findFirst({
      // A reversing entry is never reversed (`reverseMovement` refuses it), so it has no owner to warn about.
      where: { id: movementId, companyId, walletId: wallet.id, reversalOfId: null },
      select: { id: true, companyId: true, referenceType: true, referenceId: true, createdAt: true },
    });
    if (!movement) return NextResponse.json({ error: 'الحركة غير موجودة' }, { status: 404 });

    const owner = await readMovementOwner(db, movement);
    if (!owner) return NextResponse.json({ owner: null, refusedAr: null });

    const sw = await readReversalOwnerSwitch(db, companyId);
    return NextResponse.json({
      owner: { kind: owner.kind, warningAr: ownerWarningAr(owner), fixAr: OWNER_FIX_AR[owner.kind] },
      refusedAr: sw.enabled ? REVERSAL_HAS_OWNER_AR[owner.kind] : null,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
