import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { recordMovement } from '@/lib/wallets';
import { markPayableForOrders } from '@/lib/commission';
import { roundMinor } from '@/lib/money';
import { REFUND_STATES, isRefundState } from '@/lib/finance-workflow';
import { zodMessage } from '@/lib/zod-message';
import { expectedAmountFor, SETTLEMENT_ORDER_SELECT } from '@/lib/settlement';
import { inStoreOrShared } from '@/lib/store-filter';
import { collectTotalRefusal, statementNamingRefusal } from '@/lib/settlement-gates';
import { courierOrdersRefusal, walletCountryRefusal } from '@/lib/handover';
import { handoverTakes } from '@/lib/handover-takes';
import { moneyModeOf } from '@/lib/erp/money-mode';
import { erpLinkSwitch } from '@/lib/erp/switch';
import { erpLinkOff, resolveErpWallet } from '@/lib/erp/expense-money';
import { pokeErp } from '@/lib/erp/outbox';
import { readOrderLines, stageCollections } from '@/lib/statement-erp';
import { toMinor } from '@/lib/erp/statement-money';

/**
 * POST /api/ops/tracking/collect — settle by hand.
 *
 * A مندوب hands the money over in person and a company without an API sends
 * no file, so for both there is no statement to import and no barcode to
 * match on. Settlement for them is a person saying "I took the money from
 * him", against named orders, into a named wallet.
 *
 * It is the same gate as a statement approval, not a shortcut around it:
 * the wallet movement is written here and nowhere earlier, commission
 * becomes payable only now, and the amount is the NET — what the courier
 * actually hands over, after their fee. Orders already settled are refused
 * rather than counted twice.
 */

const schema = z.object({
  orderIds: z.array(z.string().uuid()).min(1).max(500),
  walletId: z.string().uuid(),
  /** What was actually handed over. Defaults to the expected net. */
  amount: z.number().positive().max(100_000_000).optional(),
  note: z.string().trim().min(3, 'الملاحظة إلزامية').max(300),
});

/**
 * S30 — THE MONEY SWAP. Read from the country's money mode, and ONLY then: OFF takes `schema` above untouched (an `erpWalletId` in the body is ignored like any unknown key).
 * SHADOW takes the same body plus an optional `erpWalletId`: given, the hand collection is ALSO told to the ERP (`collection.recorded`, one per order) beside today's local movement.
 * ON takes no local wallet at all: `erpWalletId` is the wallet the money went into, no `wallet_movements` row is written, and the orders are claimed SETTLED and made payable as always.
 */
const shadowSchema = schema.extend({ erpWalletId: z.string().trim().min(1).max(100).optional() });
const onSchema = shadowSchema.omit({ walletId: true });

/** A refusal found inside the transaction: it rolls back and this is the answer. */
class CollectStopped extends Error {
  constructor(readonly body: { code: string; error: string; orders?: string[] }) {
    super(body.code);
  }
}

/**
 * GET /api/ops/tracking/collect — WHAT THE HAND-COLLECTION DIALOG OFFERS WHEN THE COUNTRY'S MONEY MODE IS SHADOW OR ON (S30).
 *
 * `{ mode, currency, wallets }`: the ERP wallets linked to THIS store, active and in the country's own currency (the same rule the door applies). With the mode OFF — or anything
 * unreadable — it is `{ mode: 'OFF' }` and nothing else is read: the dialog is then exactly today's. The key of the door (`finance.cashbox`). No balance, no customer.
 */
export async function GET() {
  try {
    const { companyId, storeId, countryId, country } = await requireContext();
    await requirePermission('finance.cashbox');
    const mode = await moneyModeOf(db, countryId ?? country?.id);
    if (mode === 'OFF') return NextResponse.json({ mode });
    const links = await db.erpWalletStore.findMany({ where: { companyId, storeId }, select: { walletRef: true } });
    const wallets = links.length
      ? await db.erpWallet.findMany({
          where: { companyId, id: { in: links.map((l) => l.walletRef) }, isActive: true, currency: country.currencyCode },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          select: { id: true, name: true, currency: true },
        })
      : [];
    return NextResponse.json({ mode, currency: country.currencyCode, wallets });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('finance.cashbox');

    const mode = await moneyModeOf(db, country.id);
    const parsed = (mode === 'ON' ? onSchema : mode === 'SHADOW' ? shadowSchema : schema).safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
    }
    // For ON `walletId` is not in the body (and never read); the one type serves the three modes.
    const input = parsed.data as z.infer<typeof shadowSchema>;
    const erpWalletId = mode === 'OFF' ? undefined : input.erpWalletId;
    if (mode === 'ON' && !erpWalletId) {
      return NextResponse.json({ code: 'ERP_WALLET_REQUIRED', error: 'اختر محفظة الإدارة العامة اللي انحط فيها المبلغ.' }, { status: 400 });
    }

    // This store's wallet or one not placed yet — never another store's: the money goes into the drawer of the
    // store whose orders these are (the orders are read with `storeId` below). With the money mode ON there is no local wallet.
    const wallet =
      mode === 'ON'
        ? null
        : await db.wallet.findFirst({
            where: { id: input.walletId, isActive: true, ...inStoreOrShared(companyId, storeId) },
            select: { id: true, name: true, currencyCode: true, countryId: true, country: { select: { name: true } } },
          });
    if (mode !== 'ON' && !wallet) return NextResponse.json({ error: 'المحفظة غير موجودة' }, { status: 404 });
    // And of this store's country (F9): an unplaced wallet passes the store rule whatever its country.
    const otherCountry = wallet ? walletCountryRefusal(wallet, country.id) : null;
    if (otherCountry) return NextResponse.json(otherCountry, { status: 409 });
    // An ERP wallet is taken only while the company's link is on: the fact must reach the outbox or the money would leave nowhere.
    if (erpWalletId && !(await erpLinkSwitch(db, companyId))) {
      const off = erpLinkOff();
      return NextResponse.json({ code: off.code, error: off.error }, { status: off.status });
    }

    const orders = await db.order.findMany({
      where: { id: { in: parsed.data.orderIds }, companyId, storeId },
      select: {
        id: true, orderNumber: true, currency: true, settlementStatus: true,
        // How a statement line could name the order: our reference, or the courier's barcode.
        merchantRef: true, trackingNumber: true, deliveryProviderId: true,
        // Everything the settlement rule reads, in one spread. The delivered
        // lines are part of it: without them a partial delivery's expected
        // net falls back to the whole order and this dialog asks the operator
        // to take money the courier never collected.
        ...SETTLEMENT_ORDER_SELECT,
        deliveryProvider: { select: { id: true, name: true, kind: true } },
      },
    });
    if (orders.length === 0) return NextResponse.json({ error: 'لا توجد طلبات' }, { status: 404 });

    /*
     * A MARKED RETIREMENT, NOT A REMOVAL (F9, 23/11).
     *
     * «تسوية يدوية للمندوب مش تمام … بدنا نصحح الموضوع زي الكشوفات». An order WITH a courier is now handed over through the
     * manual statement — its draft, its receipts (any wallet of the country, any currency with its rate) and its approval,
     * which writes the money once. This door stays for the one case that path refuses (`NO_COURIER`): an order nobody
     * carried — and for a courier's order the statement can never take (no reference, another currency: `handoverTakes`). Its old MANUAL_COLLECTION rows stay where they are and read as they always did.
     */
    const handover = courierOrdersRefusal(orders, (o) => handoverTakes(o, country.currencyCode));
    if (handover) return NextResponse.json(handover, { status: 409 });

    // SETTLED, or a refund state the screenless finance door moved it to out of SETTLED: its money is in already (A-082).
    const alreadySettled = orders.filter((o) => o.settlementStatus === 'SETTLED' || isRefundState(o.settlementStatus));
    if (alreadySettled.length > 0) {
      return NextResponse.json(
        {
          error: `طلبات مسوّاة مسبقاً: ${alreadySettled.map((o) => o.orderNumber).join('، ')}`,
          code: 'ALREADY_SETTLED',
        },
        { status: 409 }
      );
    }

    // Only a delivered parcel owes anything. A returned one owes nothing, and
    // one still in transit has not been collected yet.
    //
    // A PARTIAL delivery owes too, and this refused it. The customer took
    // some lines and paid for them at the door, and the agent-custody report
    // already counts that among what the courier is holding. But the money
    // could never be recorded as arrived: the one endpoint that takes cash
    // in refused the order, so it sat in the courier's owing list for ever
    // with no way to clear it.
    //
    // This comment used to say `collectedAmount` holds the exact figure. It
    // does not: the door deliberately leaves that column NULL — the money is
    // the courier's statement's to write — so the expectation below is
    // rebuilt from the DELIVERED LINES. The statement's figure wins only
    // once a statement exists.
    const DELIVERED = ['DELIVERED', 'PARTIALLY_DELIVERED'];
    const notDelivered = orders.filter((o) => !DELIVERED.includes(o.shippingStatus));
    if (notDelivered.length > 0) {
      return NextResponse.json(
        {
          error: `طلبات غير مسلَّمة: ${notDelivered.map((o) => o.orderNumber).join('، ')}`,
          code: 'NOT_DELIVERED',
        },
        { status: 409 }
      );
    }

    /*
     * ONE COURIER PER HANDOVER, CHECKED HERE AND NOT ONLY BY THE SCREEN.
     *
     * The movement is written once, in the name of `orders[0]`'s courier. Orders of two couriers in one request
     * book both couriers' money under the first one's name — the second courier's cash is then nobody's on the
     * wallet statement, and the agent-custody report cannot tell who handed over what. Both screens refuse a
     * mixed selection before the press (manual matching's `readChoice`, the tracking screen's button), but an API
     * client or a stale screen does not. A null courier is its own group: a parcel with
     * no courier named is not the first courier's.
     */
    const couriers = new Set(orders.map((o) => o.deliveryProviderId ?? null));
    if (couriers.size > 1) {
      return NextResponse.json(
        {
          error: 'الطلبات من أكثر من شركة شحن أو مندوب — سجّل استلام كل واحد لحاله حتى يُكتب المبلغ باسمه.',
          code: 'MIXED_COURIER',
        },
        { status: 409 }
      );
    }

    const currencies = new Set(orders.map((o) => o.currency));
    if (currencies.size > 1) {
      return NextResponse.json({ error: 'الطلبات بعملات مختلفة', code: 'MIXED_CURRENCY' }, { status: 409 });
    }
    if (wallet && wallet.currencyCode !== orders[0].currency) {
      return NextResponse.json(
        {
          error: `عملة المحفظة (${wallet.currencyCode}) تختلف عن عملة الطلبات (${orders[0].currency})`,
          code: 'WALLET_CURRENCY_MISMATCH',
        },
        { status: 400 }
      );
    }
    // The ERP wallet: active, linked to THIS store, in the currency of the orders (the same refusals as the store expense).
    let erpWallet: { id: string; name: string; currency: string } | null = null;
    if (erpWalletId) {
      const picked = await resolveErpWallet(db, { companyId, storeId, currency: orders[0].currency, walletId: erpWalletId });
      if (!picked.ok) return NextResponse.json({ code: picked.refusal.code, error: picked.refusal.error }, { status: picked.refusal.status });
      erpWallet = picked.wallet;
    }
    const walletCurrency = wallet ? wallet.currencyCode : (erpWallet as { currency: string }).currency;
    const walletName = wallet ? wallet.name : (erpWallet as { name: string }).name;

    // The net: what the courier hands over after keeping their fee.
    const expected = roundMinor(
      // `expectedAmountFor` is the settlement matcher's own rule, reused
      // rather than restated: what the customer actually handed over, net of
      // the courier's fee and of any return fee they charged. On a PARTIAL
      // delivery that comes from the DELIVERED LINES — computing it from
      // `totalAmount` would make every partial look like the courier came up
      // short, and accuse him of a shortfall that only exists in the
      // arithmetic. Each order is rounded by the country's minor unit before
      // the sum, so the total is a sum of real per-order figures.
      orders.reduce((sum, o) => sum + expectedAmountFor(o, country.minorUnit), 0),
      country.minorUnit
    );
    const amount = roundMinor(parsed.data.amount ?? expected, country.minorUnit);
    const difference = roundMinor(amount - expected, country.minorUnit);

    /**
     * A COLLECTION DOOR CAN ONLY TAKE MONEY IN.
     *
     * `expectedAmountFor` subtracts the courier's fee AND the return fee the
     * returns desk charged him, and returns a negative answer as it stands —
     * deliberately, because rounding a real debt up to zero would hide it.
     * Measured on 2026-10-02: 3 units at 1.000 with a 2.5 fee, the customer
     * took one, the returns desk charged 2.5 to carry the rest back. At the
     * door 1.000 + 2.5 = 3.5, and 3.5 − 2.5 − 2.5 = −1.5.
     *
     * That 2.5 came from `fee.returnFee || fee.fee`, which turned a row
     * configuring 0 into the whole outbound fee; `2aa703a` deleted the
     * fallback, so `returns/route.ts:230` now charges the row's `returnFee`
     * as written and THAT route to a negative sum is closed. A configured
     * return fee still reaches one: 12 of the 25 active fee rows hold 1.5,
     * and the same parcel against one of them is 3.5 − 2.5 − 1.5 = −0.5.
     *
     * That figure went straight to `recordMovement`, which refuses anything
     * at or below zero (`wallets.ts:83`) with an English sentence no branch
     * in `api-error.ts` matches — so the operator read a 500
     * «حدث خطأ داخلي», and could not correct it by hand either: the schema
     * above is `positive()` and the dialog's field carries `min="0.001"`.
     * The order could be closed by NO amount at all, which is the very
     * failure this route was changed to prevent.
     *
     * So the refusal is named and says which way the money runs. Whether to
     * open a real negative movement — paying the courier from this screen —
     * is a product decision and is NOT taken here.
     *
     * The test is the BATCH total, not each order: a courier settles a
     * handful of parcels in one handover, and −1.5 on one against 17 on
     * another is 15.5 in the hand. Netting is what a settlement is.
     */
    /*
     * The two sentences live in `settlement-gates` (`collectTotalRefusal`): the manual statement answers with the
     * same words when its lines add up to either, so there is one text for «nothing to take in», not two.
     */
    const noMoneyIn = collectTotalRefusal({
      expected,
      owed: roundMinor(-expected, country.minorUnit),
      currency: walletCurrency,
      count: orders.length,
    });
    if (noMoneyIn) return NextResponse.json(noMoneyIn, { status: 409 });
    /*
     * The second road to the same wall: `positive()` accepts 0.004, and
     * rounding it by the country's minor unit leaves 0 — a figure the wallet
     * refuses. Named rather than 500-ed, and the sentence says the amount
     * the empty field would have recorded.
     */
    if (amount <= 0) {
      return NextResponse.json(
        {
          error:
            `المبلغ المُدخَل (${parsed.data.amount}) أصغر من أصغر وحدة في ${walletCurrency}، ` +
            `فيُقرَّب إلى صفر ولا يمكن تسجيله. أدخل مبلغاً أكبر، ` +
            `أو اترك الحقل فارغاً ليُسجَّل المتوقَّع (${expected}).`,
          code: 'AMOUNT_TOO_SMALL',
          expected,
          currency: walletCurrency,
        },
        { status: 409 }
      );
    }

    /*
     * S30 — WHAT THE ERP IS TOLD, AND WHAT IT CANNOT BE TOLD. `collection.recorded` is one fact per order with that order's own amount. A handed-over total that differs from the
     * orders' expected figures has no per-order split (and the settlement never invents one), and an order whose own figure is zero or below carries no collection: both are refused here,
     * before anything is written, whenever an ERP wallet is used. With no ERP wallet (OFF, or SHADOW without the field) none of this is asked.
     */
    const perOrder = orders.map((o) => ({ id: o.id, amount: toMinor(expectedAmountFor(o, country.minorUnit), country.minorUnit) }));
    if (erpWallet && difference !== 0) {
      return NextResponse.json(
        { code: 'ERP_AMOUNT_DIFFERS', error: 'المبلغ لازم يطابق المتوقَّع بالضبط عشان يتسجّل بالإدارة العامة — اترك الحقل فاضي.', expected, currency: walletCurrency },
        { status: 409 }
      );
    }
    if (erpWallet && perOrder.some((o) => o.amount <= 0)) {
      return NextResponse.json({ code: 'ERP_ORDER_NOT_POSITIVE', error: 'طلب بالدفعة مبلغه المتوقَّع صفر أو أقل — سجّله لحاله مش مع باقي الطلبات.', currency: walletCurrency }, { status: 409 });
    }

    const party = orders[0].deliveryProvider?.name ?? 'تحصيل يدوي';

    let staged = 0;
    let result;
    try {
      result = await db.$transaction(async (tx) => {
      /**
       * AN ORDER A STATEMENT SPEAKS FOR IS NOT COLLECTED BY HAND.
       *
       * The statement writes this money at its approval (or already did, with a MISMATCHED line too), so a
       * hand collection of the same order books it twice — once as «تحصيل شركة الشحن» from the statement,
       * once as «تحصيل يدوي» from here. Read inside the transaction, with the lines of THIS store's
       * statements only. A sweep row «MISSING_IN_STATEMENT» is not a line, so it never blocks.
       */
      const refs = orders.map((o) => o.merchantRef).filter((r): r is string => !!r);
      const barcodes = orders.map((o) => o.trackingNumber).filter((b): b is string => !!b);
      const readLines = () =>
        refs.length + barcodes.length === 0
          ? Promise.resolve([])
          : tx.statementLine.findMany({
              where: {
                statement: { companyId, storeId },
                OR: [
                  ...(refs.length ? [{ merchantRef: { in: refs } }] : []),
                  ...(barcodes.length ? [{ barcode: { in: barcodes } }] : []),
                ],
              },
              select: {
                merchantRef: true,
                barcode: true,
                statement: { select: { reference: true, status: true, approvedAt: true, deliveryProviderId: true } },
                // A line the matching EXCLUDED (zero, «تم ارجاعها» / «مؤجلة») carries no money for the order.
                matches: { select: { result: true } },
              },
            });
      const lines = await readLines();
      /**
       * AND A LINE A PERSON TIED TO THE ORDER BY HAND.
       *
       * «اربطه بطلب» ties a line whose reference named nothing of ours, so that line carries neither the
       * order's reference nor its barcode and the read above cannot see it. It is found through the match row
       * that holds the link: any row of any statement that has a line and this order. Without it a linked
       * order could be collected here and then paid again when the statement is approved.
       */
      const tiedLines = () =>
        tx.settlementMatch.findMany({
          where: { companyId, orderId: { in: orders.map((o) => o.id) }, statementLineId: { not: null } },
          select: {
            orderId: true,
            result: true,
            statement: { select: { reference: true, status: true, approvedAt: true, deliveryProviderId: true } },
          },
        });
      const covered = statementNamingRefusal(orders, lines, await tiedLines());
      if (covered) throw new CollectStopped(covered);

      /**
       * ONE PRESS BOOKS THE MONEY, EVEN IF TWO ARE IN FLIGHT.
       *
       * The SETTLED check above was read outside this transaction, so two simultaneous presses both passed it
       * and both wrote the money. The orders are claimed here, conditionally — only those not yet SETTLED —
       * and the claim must take every one of them: the second press waits on the rows, finds them settled,
       * gets a short count and rolls back before it writes a movement.
       */
      const claimed = await tx.order.updateMany({
        // …and not in a refund state either (A-082): the same rule as the pre-check above, inside the claim.
        where: { id: { in: orders.map((o) => o.id) }, settlementStatus: { not: 'SETTLED' }, NOT: { settlementStatus: { in: [...REFUND_STATES] } } },
        data: { settlementStatus: 'SETTLED' },
      });
      if (claimed.count !== orders.length) {
        throw new CollectStopped({ code: 'ALREADY_SETTLED', error: 'انحصّل من قبل — حدّث الصفحة' });
      }
      // The claim holds the orders' rows, and a link takes the same row before it reads the order's state.
      // So a link that committed while this press waited is visible HERE, and one that has not yet read the
      // order will find it settled: asked again after the claim, the two cannot both succeed.
      // The statements' own lines are read again too: a «مطابق يدوي» that added this order to a draft while this
      // press waited on the row is visible now (review of #67, 29/10), so the two cannot both book the money.
      const lateCover = statementNamingRefusal(orders, await readLines(), await tiedLines());
      if (lateCover) throw new CollectStopped(lateCover);

      // With the money mode ON no local wallet is touched: the ERP wallet is the only wallet and the fact below is what moves it.
      const movement = wallet ? await recordMovement(tx, {
        companyId,
        walletId: wallet.id,
        direction: 'IN',
        amount,
        party: `تحصيل يدوي — ${party}`,
        category: 'COURIER_SETTLEMENT',
        note: parsed.data.note,
        referenceType: 'MANUAL_COLLECTION',
        referenceId: orders[0].id,
        createdById: user.id,
      }) : null;

      // Settled orders make their commission payable — the same rule as a
      // statement approval, reached by a different road.
      await markPayableForOrders(tx, companyId, orders.map((o) => o.id));

      for (const order of orders) {
        await tx.orderActivity.create({
          data: {
            companyId, orderId: order.id, userId: user.id,
            action: 'MANUAL_COLLECTION',
            metadata: JSON.stringify({
              wallet: walletName, party, movementId: movement ? movement.id : null, note: parsed.data.note,
            }),
          },
        });
      }

      // S30 — the same transaction: the claim of the orders and the facts told to the ERP stand or fall together.
      if (erpWallet) {
        const read = await readOrderLines(tx, companyId, orders.map((o) => o.id));
        if (read.unkeyed.size > 0) {
          throw new CollectStopped({ code: 'ERP_ORDER_NOT_LINKED', error: 'منتج بالطلب مو مربوط بالإدارة العامة — اربطه أول عشان توصل القطع المسلَّمة.', orders: orders.filter((o) => read.unkeyed.has(o.id)).map((o) => o.orderNumber) });
        }
        // Every order here carries money (refused above otherwise); one with NO delivered piece has nothing the ERP can split it by.
        if (read.noPieces.size > 0) {
          throw new CollectStopped({ code: 'ERP_ORDER_NO_PIECES', error: 'الطلب عليه فلوس بس ولا قطعة منه مسجّلة إنها وصلت للزبون — صحّح القطع المسلَّمة أول عشان توصل للإدارة العامة.', orders: orders.filter((o) => read.noPieces.has(o.id)).map((o) => o.orderNumber) });
        }
        staged = await stageCollections(tx, {
          companyId, storeId, walletId: erpWallet.id, currency: orders[0].currency, minorUnit: country.minorUnit, timezone: country.timezone,
          at: new Date(), orders: perOrder, lines: read.lines,
        });
        if (staged !== orders.length) throw new CollectStopped({ code: 'ERP_LINK_OFF', error: erpLinkOff().error });
      }

      return movement;
      });
    } catch (e) {
      if (e instanceof CollectStopped) return NextResponse.json(e.body, { status: 409 });
      throw e;
    }

    await logAudit({
      companyId, userId: user.id, action: 'MANUAL_COLLECTION',
      entity: result ? 'WalletMovement' : 'Order', entityId: result ? result.id : orders[0].id,
      newData: {
        orders: orders.map((o) => o.orderNumber),
        wallet: walletName, party, expected, amount, difference, note: parsed.data.note,
        // S30: said only when the ERP was told, so an OFF country's audit row is what it always was.
        ...(erpWallet ? { erpWalletId: erpWallet.id, announced: staged } : {}),
      },
    });
    if (staged > 0) {
      try {
        await pokeErp(companyId);
      } catch {
        /* a lost poke costs at most the minute the ERP waits anyway */
      }
    }

    return NextResponse.json({
      orders: orders.length,
      expected,
      amount,
      difference,
      currency: walletCurrency,
      message:
        difference === 0
          ? `استُلم ${amount} ${walletCurrency} عن ${orders.length} طلباً`
          : `استُلم ${amount} ${walletCurrency} عن ${orders.length} طلباً — بفارق ${difference} عن المتوقَّع`,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
