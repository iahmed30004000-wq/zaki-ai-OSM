import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { fileHash, parseStatement, receiptGapOf } from '@/lib/settlement';
import { isManualDraftHash, isManualHash } from '@/lib/manual-statement-rules';
import { openLineWhere } from '@/lib/statement-open-lines';
import { perLineSettlementOn } from '@/lib/per-line-settlement-switch';
import { SETTLING_WORDS } from '@/lib/per-line-settlement-words';
import { roundMinor } from '@/lib/money';
import { zodMessage } from '@/lib/zod-message';
import { courierScope } from '@/lib/couriers/scope';
import { readLimit, readPage } from '@/lib/numeric-input';
import { erpWalletNames, receiptWalletName } from '@/lib/receipt-wallet';
import { moneyModeOf } from '@/lib/erp/money-mode';
import { erpOpenLink } from '@/lib/erp/erp-open-link';
import { STATEMENTS_LEGACY_LIMIT, STATEMENTS_MAX_LIMIT, statementsChoice, statementsWhere } from '@/lib/statements-list';

/**
 * Courier statements — step 1 of settlement.
 *
 *   GET  /api/finance/statements
 *   POST /api/finance/statements   { deliveryProviderId, fileName, content, ... }
 *
 * The file's SHA-256 is stored and unique per company: importing the same
 * statement twice is impossible, which is the whole point of the hash.
 */

const importSchema = z.object({
  deliveryProviderId: z.string().uuid(),
  reference: z.string().trim().min(2).max(80),
  fileName: z.string().trim().min(1).max(200),
  /**
   * The courier's file. Either its text (CSV) or base64 for a spreadsheet —
   * couriers send .xlsx far more often than CSV, so both are accepted and
   * the parser decides by looking at the bytes.
   */
  content: z.string().min(2).max(20_000_000),
  encoding: z.enum(['text', 'base64']).default('text'),
  periodFrom: z.string().datetime().optional().nullable(),
  periodTo: z.string().datetime().optional().nullable(),
});

/**
 * The list of statements. Every query word is OPTIONAL (`statements-list.ts`): `?q=` (reference or file name) · `?status=` ·
 * `?from=&to=` (the day imported) · `?page=&limit=`. With none of them the answer is the newest hundred, as it always was; the
 * `pagination` object is the one addition, and it is always sent.
 */
export async function GET(req?: Request) {
  try {
    const { companyId, storeId, country } = await requireContext();
    await requirePermission('settlement.view');

    const { searchParams } = new URL(req?.url ?? 'http://local/');
    const where = statementsWhere({ companyId, storeId }, statementsChoice(searchParams));
    const limit = readLimit(searchParams, STATEMENTS_LEGACY_LIMIT, STATEMENTS_MAX_LIMIT);
    const total = await db.courierStatement.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / limit));
    // A page past the end is answered with the last one, and `pagination.page` says so.
    const page = Math.min(readPage(searchParams), totalPages);

    const statements = await db.courierStatement.findMany({
      where,
      // The id ends the order: two statements imported in the same instant must not swap between pages.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        _count: { select: { lines: true, receipts: true, matches: true } },
        /*
         * THE RECEIPTS THEMSELVES, because a count cannot be checked.
         *
         * `amount` alone was selected here and nothing read it. The screen
         * showed «٣ إيصال» and no way to see which three, so a proof
         * uploaded against one of them had nowhere to be looked at — and a
         * proof nobody can open is not a proof, it is a file.
         *
         * `proofKey` is NOT sent. It is a storage path and the browser has
         * no use for one: the link is built from the receipt's id, and the
         * server reads the key off the row. Sending it would publish the
         * layout of the uploads directory to every screen.
         */
        receipts: {
          orderBy: { receivedAt: 'asc' },
          select: {
            id: true,
            amount: true,
            currencyCode: true,
            // For the gap below, read here rather than once more per statement (F-25 · A-080). Not sent to the browser.
            exchangeRate: true,
            receivedAt: true,
            note: true,
            proofName: true,
            proofMime: true,
            proofSize: true,
            erpWalletId: true,
            wallet: { select: { name: true } },
          },
        },
      },
    });

    /*
     * THE LINES STILL A QUESTION, per statement, by the SAME rule the approval counts (`statement-open-lines`): the
     * counter beside each statement and the gate on its approval button cannot disagree, because they read one
     * function. One grouped read for the page, not one per statement.
     */
    const openRows = statements.length === 0
      ? []
      : await db.settlementMatch.groupBy({
          by: ['statementId'],
          where: { companyId, statementId: { in: statements.map((s) => s.id) }, ...openLineWhere() },
          _count: { _all: true },
        });
    const openOf = new Map(openRows.map((r): [string, number] => [r.statementId, r._count._all]));

    /*
     * «تسوية السطور النظيفة عند الاعتماد» — read ONLY while the owner's switch is on, so that with it off this answer is what it was.
     * `cleanWaiting`: the clean lines of an approved, still-open statement whose orders are not settled yet — the number on «سوّي
     * الطلبات النظيفة هلّق» (a statement approved before the switch, or with an order that was not settlable at the time). And the words
     * the screens show in place of their own, which would be false in this mode (`per-line-settlement-words`).
     */
    const perLine = await perLineSettlementOn(db, companyId);
    const waitingRows = !perLine || statements.length === 0
      ? []
      : await db.settlementMatch.groupBy({
          by: ['statementId'],
          where: {
            companyId, statementId: { in: statements.map((s) => s.id) },
            result: 'MATCHED', orderId: { not: null }, appliedAt: null,
            statement: { approvedAt: { not: null }, matchingClosedAt: null },
          },
          _count: { _all: true },
        });
    const waitingOf = new Map(waitingRows.map((r): [string, number] => [r.statementId, r._count._all]));

    // S30b: a receipt of an ON country has no local wallet — its ERP wallet's name (one read, and none when every receipt has a local wallet).
    const erpNames = await erpWalletNames(db, companyId, statements.flatMap((s) => s.receipts));
    // S30b: the receipt form asks for an ERP wallet only in a SHADOW or ON country; OFF adds no key.
    const erpMode = await moneyModeOf(db, country.id);
    // 2/1/2027: an APPROVED statement with no receipt of ours is waiting on the ERP, where the money is recorded — one read for the page, only when such a row is on it.
    const erpUrl = erpMode !== 'OFF' && statements.some((s) => s.approvedAt && s.receipts.length === 0) ? await erpOpenLink() : null;

    return NextResponse.json({
      statements: statements.map((s) => ({
        id: s.id,
        ...(erpMode === 'OFF' ? {} : { erpMode }),
        ...(erpUrl && s.approvedAt && s.receipts.length === 0 ? { erpUrl } : {}),
        reference: s.reference,
        fileName: s.fileName,
        status: s.status,
        // The stamp of the act, not the place in the flow. The screens gate
        // their match and approve buttons on this, because `status` alone
        // could be written back to MATCHED over an approved statement.
        approvedAt: s.approvedAt,
        // The matching's close: the orders are settled. Null after the approval while a line is still a question.
        matchingClosedAt: s.matchingClosedAt,
        // A statement a person gathered by hand, and whether it is still the open draft (orders can be added,
        // there is no reference and no receipt yet). The hash itself is not sent: only what the screen draws.
        manual: isManualHash(s.fileHash),
        draft: isManualDraftHash(s.fileHash),
        currencyCode: s.currencyCode,
        totalAmount: Number(s.totalAmount),
        createdAt: s.createdAt,
        periodFrom: s.periodFrom,
        periodTo: s.periodTo,
        counts: { ...s._count, openLines: openOf.get(s.id) ?? 0, ...(perLine ? { cleanWaiting: waitingOf.get(s.id) ?? 0 } : {}) },
        receipts: s.receipts.map((r) => ({
          id: r.id,
          amount: Number(r.amount),
          currencyCode: r.currencyCode,
          receivedAt: r.receivedAt,
          note: r.note,
          wallet: receiptWalletName(r, erpNames),
          // `hasProof` rather than the key: what the screen needs to know
          // is whether there is something to open.
          proof: r.proofName ? { name: r.proofName, mime: r.proofMime, size: r.proofSize } : null,
        })),
        // The gap from the receipts already read for this page — `receiptGap`'s own arithmetic, with no read per statement.
        gap: receiptGapOf(s, s.receipts, country.minorUnit),
      })),
      pagination: { total, page, limit, totalPages },
      // The words the screens show in place of their own while the owner's switch is on (absent otherwise).
      ...(perLine ? { settling: SETTLING_WORDS } : {}),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('settlement.upload');

    const parsed = importSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    const input = parsed.data;

    // F-12 · A-126: a statement is this store's money from this store's courier — found by the store. Another store's
    // courier, or one placed nowhere, is «not found» and nothing is imported. A courier SWITCHED OFF is still accepted:
    // its last statement is money it still owes us, and refusing it would stop that money coming in.
    const provider = await db.deliveryProvider.findFirst({
      where: { id: input.deliveryProviderId, ...courierScope(companyId, storeId) },
      select: { id: true, name: true },
    });
    if (!provider) return NextResponse.json({ error: 'شركة الشحن غير موجودة' }, { status: 404 });

    // Hash the bytes as received: the same file re-encoded must still be
    // recognised as the same file.
    const fileBytes =
      input.encoding === 'base64' ? Buffer.from(input.content, 'base64') : Buffer.from(input.content, 'utf8');
    const hash = fileHash(fileBytes);
    const duplicate = await db.courierStatement.findFirst({
      where: { companyId, fileHash: hash },
      select: { id: true, reference: true, createdAt: true },
    });
    if (duplicate) {
      return NextResponse.json(
        {
          error: `هذا الكشف مستورد مسبقاً باسم ${duplicate.reference}`,
          code: 'DUPLICATE_STATEMENT',
          statementId: duplicate.id,
        },
        { status: 409 }
      );
    }

    const read = parseStatement(fileBytes);
    if (read.error) return NextResponse.json({ error: read.error, code: 'UNREADABLE_FILE' }, { status: 400 });
    const { rows } = read;
    const blankLines = read.blankLines ?? 0;
    const words = read.words ?? { byOutcome: {}, unknown: [] };
    /*
     * THE TOTAL IS ROUNDED ONCE, HERE, AND EVERYTHING BELOW READS THAT ONE NUMBER.
     *
     * `read.total` is a running float sum of two hundred lines — 292 lines of a real file added up to
     * `2869.040000000001`. The column was already written through `roundMinor`, but the audit row and the
     * answer carried the raw sum, so the screen told the seller «بإجمالي 2869.040000000001» for a statement
     * that holds 2,869.04. The answer also names the currency and its minor unit, so the screen can write the
     * figure the way every other money figure is written instead of printing a bare number.
     */
    const total = roundMinor(read.total, country.minorUnit);

    const statement = await db.$transaction(async (tx) => {
      const created = await tx.courierStatement.create({
        data: {
          companyId,
          storeId,
          deliveryProviderId: provider.id,
          reference: input.reference,
          periodFrom: input.periodFrom ? new Date(input.periodFrom) : null,
          periodTo: input.periodTo ? new Date(input.periodTo) : null,
          totalAmount: total,
          currencyCode: country.currencyCode,
          fileName: input.fileName,
          fileHash: hash,
          uploadedById: user.id,
        },
      });
      await tx.statementLine.createMany({
        data: rows.map((r) => ({
          statementId: created.id,
          merchantRef: r.merchantRef,
          barcode: r.barcode,
          amount: r.amount,
          // Kept so a difference in the net can be traced to its cause: a
          // collection short, or a fee higher than agreed.
          collected: r.collected,
          fee: r.fee,
          status: r.status,
          rawRow: r.rawRow,
          // Who the parcel went to, under the headings the file wrote them: the raw row above keeps every cell but
          // cannot say which is the phone. Shown and searched by the hand link; never a matching key.
          receiverName: r.receiver.name,
          receiverPhone: r.receiver.phone,
          receiverAddress: r.receiver.address,
          receiverCity: r.receiver.city,
          receiverArea: r.receiver.area,
        })),
      });
      return created;
    });

    await logAudit({
      companyId, userId: user.id, action: 'STATEMENT_IMPORTED',
      entity: 'CourierStatement', entityId: statement.id,
      newData: {
        reference: input.reference, courier: provider.name, rows: rows.length, total, fileHash: hash,
        // The lines the company named and wrote no money against (kept as 0), and the status words nobody has met.
        blankLines, unknownWords: words.unknown,
      },
    });

    return NextResponse.json(
      {
        statement, rows: rows.length, total, currencyCode: country.currencyCode, minorUnit: country.minorUnit,
        blankLines, unknownWords: words.unknown,
      },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
