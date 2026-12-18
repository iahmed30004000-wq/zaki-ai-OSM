import { NextResponse } from 'next/server';
import { readLimit } from '@/lib/numeric-input';
import { z } from 'zod';
import { db } from '@/lib/db';
import { inStore } from '@/lib/store-filter';
import { requireContext } from '@/lib/geo-context';
import { can, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { ExpenseRefused, expenseVoidWasAnnounced, MOVEMENT_CATEGORIES, PartnerDrawRefused, recordMovement, reverseMovement, walletBalance } from '@/lib/wallets';
import { zodMessage } from '@/lib/zod-message';
import { handMovementRefusal } from '@/lib/hand-movement-rules';
import { readOccurredAt } from '@/lib/real-date';
import { movementListRows } from '@/lib/history-export';
import { NO_FILTERS, movementsWhere } from '@/lib/history-export-core';
import { movedToErpResponse, partnersMovedToErp } from '@/lib/erp/partners-moved';
import { ReversalHasOwner } from '@/lib/reversal-owner';
import { readReversalOwnerSwitch } from '@/lib/reversal-owner-switch';
import { DUPLICATE_MOVEMENT, PressTwin, holdWallet, pressTwinSince } from '@/lib/press-twin';

/**
 * Wallet movements.
 *
 *   GET   /api/finance/wallets/:id/movements
 *   POST  /api/finance/wallets/:id/movements        record one
 *   PATCH /api/finance/wallets/:id/movements        reverse one (with a reason)
 *   GET   /api/finance/wallets/:id/movements/owner  what a movement belongs to, for the reversal dialog (`owner/route.ts`, F-27)
 *
 * There is NO DELETE, for any role including the owner: a correction is a
 * reversing entry linked to the original.
 */

const createSchema = z.object({
  direction: z.enum(['IN', 'OUT']),
  amount: z.number().positive().max(1_000_000_000),
  party: z.string().trim().min(2, 'اذكر الطرف').max(120),
  category: z.enum(MOVEMENT_CATEGORIES),
  note: z.string().trim().min(3, 'الملاحظة إلزامية').max(300),
  /**
   * «تاريخ الحركة الفعلي» (22/11): when the money really moved, an ISO moment. Absent = the registration moment. Read by
   * `readOccurredAt` below (future beyond five minutes, malformed, or before 2020 → an Arabic refusal with its code).
   */
  occurredAt: z.unknown().optional(),
});

const reverseSchema = z.object({
  movementId: z.string().uuid(),
  reason: z.string().trim().min(5, 'سبب القيد العكسي إلزامي').max(300),
});

/**
 * The wallet, if it is this store's.
 *
 * The store is a parameter and not an ambient value: every caller already
 * has one from requireContext, and a helper that quietly read a wider scope
 * would undo the filter at the one place all three handlers go through.
 */
async function walletOf(id: string, companyId: string, storeId: string | null) {
  return db.wallet.findFirst({
    where: { id, ...inStore(companyId, storeId) },
    include: { country: { select: { minorUnit: true, timezone: true } } },
  });
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { companyId, storeId } = await requireContext();
    // READING the ledger is the cash box's view key (PR-9); recording and reversing stay on the cash actions' key.
    await requirePermission('finance.cashbox_view');

    const wallet = await walletOf(id, companyId, storeId);
    if (!wallet) return NextResponse.json({ error: 'المحفظة غير موجودة' }, { status: 404 });

    const take = readLimit(new URL(req.url).searchParams, 100, 300);
    /*
     * THE LATEST REGISTRATIONS, SHOWN BY THEIR REAL DATE (22/11). Which rows: the newest `take` by registration, as always (so a
     * movement registered today with yesterday's date is on the list the moment it is written). In what order: the real date, then
     * the registration (lib/real-date `byRealDateDesc`). `reversedBy` carries the reversing entry's reason and moment for the panel.
     */
    // The STORE's day, which is the wallet's country's: «سُجّلت …» is said only when the two moments fall on different days there.
    const timeZone = wallet.country.timezone ?? 'Asia/Damascus';
    // The list's body lives in lib/history-export (22/11, F5) so the history file reads the same rows through the same code; this
    // door's clause is the builder's with no filter: `{ walletId }`, as it always was.
    const movements = await movementListRows(movementsWhere({ walletId: id }, NO_FILTERS, timeZone), take, timeZone);

    return NextResponse.json({
      balance: await walletBalance(db, id, wallet.country.minorUnit),
      movements,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('finance.cashbox');

    const wallet = await walletOf(id, companyId, storeId);
    if (!wallet) return NextResponse.json({ error: 'المحفظة غير موجودة' }, { status: 404 });
    if (!wallet.isActive) return NextResponse.json({ error: 'المحفظة موقوفة' }, { status: 409 });

    const parsed = createSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }

    /*
     * WHAT A PERSON MAY TYPE. A courier's collection has two doors of its own (the receipt of an approved
     * statement, «استلمت منه») and a transfer has one; typing them here wrote the same money a second time
     * when the statement was approved. Each remaining category also runs in one direction only where it can.
     * The rule is lib/hand-movement-rules, which the dialog reads to offer only these pairs.
     */
    const refused = handMovementRefusal(parsed.data.category, parsed.data.direction);
    if (refused) return NextResponse.json(refused, { status: 409 });

    // The real date, when one was typed. The registration (`createdAt`) is the database's own and cannot be sent.
    const real = readOccurredAt(parsed.data.occurredAt, new Date());
    if (!real.ok) return NextResponse.json({ error: real.errorAr, errorAr: real.errorAr, code: real.code }, { status: 400 });

    // A-078: one press is one movement. The wallet row is held, and a movement of the same person, direction, party, kind and amount written
    // here in the last half minute — and not reversed — is this press again (the partners' draws door does the same).
    let movement;
    try {
      movement = await db.$transaction(async (tx) => {
        await holdWallet(tx, id);
        const twin = await tx.walletMovement.findFirst({
          where: {
            companyId, walletId: id, direction: parsed.data.direction, amount: parsed.data.amount, party: parsed.data.party,
            category: parsed.data.category, createdById: user.id, createdAt: { gte: pressTwinSince() }, reversedBy: null,
            // a reversing entry is no twin: it has the same party, kind and amount, the other way round, and is itself never reversed
            reversalOfId: null,
          },
          select: { id: true },
        });
        if (twin) throw new PressTwin(DUPLICATE_MOVEMENT);
        return recordMovement(tx, {
          companyId,
          walletId: id,
          direction: parsed.data.direction,
          amount: parsed.data.amount,
          party: parsed.data.party,
          category: parsed.data.category,
          note: parsed.data.note,
          ...(real.value ? { occurredAt: real.value } : {}),
          createdById: user.id,
        });
      });
    } catch (e) {
      if (e instanceof PressTwin) return NextResponse.json(e.refusal, { status: 409 });
      throw e;
    }

    const { occurredAt: _typed, ...said } = parsed.data;
    void _typed;
    await logAudit({
      companyId, userId: user.id, action: 'WALLET_MOVEMENT_RECORDED',
      entity: 'WalletMovement', entityId: movement.id,
      newData: { wallet: wallet.name, ...said, ...(real.value ? { occurredAt: real.value.toISOString() } : {}) },
    });

    return NextResponse.json(
      { movement, balance: await walletBalance(db, id, wallet.country.minorUnit) },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, companyId, storeId } = await requireContext();
    await requirePermission('finance.cashbox');

    const wallet = await walletOf(id, companyId, storeId);
    if (!wallet) return NextResponse.json({ error: 'المحفظة غير موجودة' }, { status: 404 });

    const parsed = reverseSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }

    // S31 — a partner's draw is the partners card's, and the partners card lives in the ERP for an ON country: taking one back is a write on it. Only the mode is read for every other
    // reversal (and it never throws; unreadable = OFF = today's door); the movement's kind is read only for an ON country.
    const moved = await partnersMovedToErp(db, wallet.countryId);
    if (moved) {
      const original = await db.walletMovement.findFirst({ where: { id: parsed.data.movementId, walletId: id }, select: { category: true } });
      if (original?.category === 'PARTNER_DRAW') return movedToErpResponse(moved);
    }

    /*
     * F-27: «قيد عكسي ما بيقبل حركة إلها صاحب», the company's switch, read BEFORE the transaction: a read that fails is OFF (today's
     * door) and can never abort the reversal's transaction. `reverseMovement` acts on it only for the four kinds that have an owner.
     */
    const refuseOwned = (await readReversalOwnerSwitch(db, companyId)).enabled;

    try {
      /*
       * ONE TRANSACTION. The money of an EXPENSE coming back also cancels the expense (it left the profit only
       * when the reversal was made from the expense list), and the mark and the reversing entry are one fact: a
       * mark with no reversal, or a reversal with the expense still counted, is the fault this closes.
       * Cancelling an expense is a finance edit, so a cashier who may reverse a movement does not by that alone.
       */
      const reversal = await db.$transaction((tx) =>
        reverseMovement(tx, {
          companyId,
          // The wallet the caller was authorised for, not one the body names.
          walletId: id,
          movementId: parsed.data.movementId,
          reason: parsed.data.reason,
          createdById: user.id,
          mayCancelExpense: can(user, 'finance.update'),
          // Taking a partner's draw back moves his balance in the partners' statement: that is the partners' key, not the cash box's.
          mayReversePartnerDraw: can(user, 'finance.partners'),
          refuseOwned,
        })
      );
      await logAudit({
        companyId, userId: user.id, action: 'WALLET_MOVEMENT_REVERSED',
        entity: 'WalletMovement', entityId: reversal.id,
        previousData: { original: parsed.data.movementId },
        newData: { reason: parsed.data.reason },
      });
      if (reversal.referenceType === 'EXPENSE') {
        const erpVoided = reversal.referenceId ? await expenseVoidWasAnnounced(db, companyId, reversal.referenceId) : false;
        await logAudit({
          companyId, userId: user.id, action: 'EXPENSE_VOIDED',
          entity: 'Expense', entityId: reversal.referenceId ?? reversal.id,
          newData: { reason: parsed.data.reason, moneyReturned: true, reversalId: reversal.id, ...(erpVoided ? { erpVoided: true } : {}) },
        });
      }
      /*
       * A leg of a TRANSFER was reversed: `reverseMovement` carried the other leg with it, in the same transaction (a
       * transfer is never reversed half). The transfer's own trail says so, and the answer tells the screen, which says it
       * to the person: «القيد العكسي ما بيسمع بالتحويلات» (14/11).
       */
      const ofTransfer = reversal.referenceType === 'TRANSFER' && !!reversal.referenceId;
      if (ofTransfer) {
        await logAudit({
          companyId, userId: user.id, action: 'WALLET_TRANSFER_REVERSED',
          entity: 'WalletTransfer', entityId: reversal.referenceId as string,
          newData: { reason: parsed.data.reason, from: 'WALLET_MOVEMENT', walletId: id },
        });
      }
      return NextResponse.json(
        { reversal, balance: await walletBalance(db, id, wallet.country.minorUnit), ...(ofTransfer ? { transferReversed: true } : {}) },
        { status: 201 }
      );
    } catch (e) {
      if (e instanceof ExpenseRefused) {
        return NextResponse.json({ error: e.message, code: e.code }, { status: e.code === 'NOT_ALLOWED' ? 403 : 409 });
      }
      if (e instanceof PartnerDrawRefused) {
        return NextResponse.json({ error: e.message, code: e.code }, { status: 403 });
      }
      // F-27: the company's switch is ON and the movement is the money of a row the reversal would leave as it was. Nothing was written.
      if (e instanceof ReversalHasOwner) {
        return NextResponse.json({ error: e.message, errorAr: e.message, code: e.code, kind: e.kind }, { status: 409 });
      }
      return NextResponse.json({ error: e instanceof Error ? e.message : 'تعذر القيد العكسي' }, { status: 409 });
    }
  } catch (error) {
    return apiErrorResponse(error);
  }
}
