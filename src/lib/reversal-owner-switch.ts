import type { Prisma } from '@prisma/client';
import { updateCompanySettings } from './company-settings';
import type { db } from './db';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «قيد عكسي ما بيقبل حركة إلها صاحب» — WHERE THE SWITCH LIVES: `Company.settings.reversalRefusesOwned`.
 *
 * F-27 of the audit (A-074), the owner's open decision D-20 option «أ». The wallet screen's «قيد عكسي» on the money of a hand
 * collection, a statement receipt, a payslip or a commission payout returns the money and leaves its owner as it was
 * (`reversal-owner.ts`). OFF — the default — the reversal is exactly what it was, and the dialog says what it leaves. ON,
 * `reverseMovement` refuses those four kinds inside its own transaction (409 `REVERSAL_HAS_OWNER`) with a sentence that names the
 * right way back. It refuses; it never changes a figure.
 *
 * The twin of `offer-follows-lines-switch.ts` (F-10): no column and no migration, `{ enabled, enabledAt }` written under the company
 * row's lock (`updateCompanySettings`), a real change audited in the same transaction. Not cached: it is read once per reversal press
 * and once per dialog. The wallet door reads it BEFORE the reversal's transaction and hands it to `reverseMovement` (`refuseOwned`),
 * so a read that fails is OFF and never aborts that transaction.
 *
 * ── OFF UNLESS IT IS PLAINLY ON ──
 *
 * A missing key, a broken document, a stored value that is not a real `true` with a real date, and a read that FAILS are all OFF —
 * OFF is today's door, so an error can never take a way out away from somebody.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const REVERSAL_REFUSES_OWNED_KEY = 'reversalRefusesOwned';

export interface ReversalOwnerSwitch {
  enabled: boolean;
  /** When it went on (the SERVER's clock); null while it is off. */
  enabledAt: Date | null;
}

export const REVERSAL_OWNER_SWITCH_OFF: ReversalOwnerSwitch = { enabled: false, enabledAt: null };

interface Stored {
  enabled: boolean;
  enabledAt: string | null;
}

/** A stored value as this build understands it — anything but a plain «on, since a valid date» is off. */
export function parseReversalOwnerSwitch(raw: unknown): ReversalOwnerSwitch {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (o.enabled !== true || typeof o.enabledAt !== 'string') return REVERSAL_OWNER_SWITCH_OFF;
  const when = new Date(o.enabledAt);
  return Number.isNaN(when.getTime()) ? REVERSAL_OWNER_SWITCH_OFF : { enabled: true, enabledAt: when };
}

/** The switch for this company, read with the client given (the wallet door reads it with `db`, before its transaction). OFF on any failure. */
export async function readReversalOwnerSwitch(client: Client, companyId: string): Promise<ReversalOwnerSwitch> {
  try {
    const company = await client.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    const settings = typeof company?.settings === 'string' && company.settings ? JSON.parse(company.settings) : {};
    return parseReversalOwnerSwitch(settings?.[REVERSAL_REFUSES_OWNED_KEY]);
  } catch {
    return REVERSAL_OWNER_SWITCH_OFF;
  }
}

/** A switch as the audit row and the door's answer say it. */
export function reversalOwnerSwitchView(sw: ReversalOwnerSwitch): { enabled: boolean; enabledAt: string | null } {
  return { enabled: sw.enabled, enabledAt: sw.enabledAt ? sw.enabledAt.toISOString() : null };
}

/**
 * Turn it on or off. Turning it on while it is on keeps the first moment; off clears it.
 *
 * WHAT IT WAS is read UNDER THE COMPANY ROW'S LOCK (the `change` callback of `updateCompanySettings`), and a real change is audited
 * in the SAME transaction: a change after someone else's change is recorded against what was really there, and an audit row that
 * cannot be written takes the save back with it.
 */
export async function saveReversalOwnerSwitch(
  companyId: string,
  enabled: boolean,
  who: { userId: string | null },
  now: Date = new Date()
): Promise<{ before: ReversalOwnerSwitch; saved: ReversalOwnerSwitch }> {
  let before: ReversalOwnerSwitch = REVERSAL_OWNER_SWITCH_OFF;
  const stored = await updateCompanySettings<Stored>(
    companyId,
    REVERSAL_REFUSES_OWNED_KEY,
    (current) => {
      before = parseReversalOwnerSwitch(current);
      if (!enabled) return { enabled: false, enabledAt: null };
      return { enabled: true, enabledAt: (before.enabled && before.enabledAt ? before.enabledAt : now).toISOString() };
    },
    async (tx, saved) => {
      const after = parseReversalOwnerSwitch(saved);
      if (after.enabled === before.enabled) return;
      await tx.auditLog.create({
        data: {
          companyId,
          userId: who.userId,
          action: 'REVERSAL_OWNER_SWITCHED',
          entity: 'Company',
          entityId: companyId,
          previousData: JSON.stringify(reversalOwnerSwitchView(before)),
          newData: JSON.stringify(reversalOwnerSwitchView(after)),
        },
      });
    }
  );
  return { before, saved: parseReversalOwnerSwitch(stored) };
}
