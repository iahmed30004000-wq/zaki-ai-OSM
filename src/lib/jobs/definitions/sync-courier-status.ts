import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { adapterFor } from '../../couriers';
import { applyCourierEvent, keepWhatTheCourierSaid } from '../../couriers/apply-event';
import { autoDeliverContext, autoDeliverParcel, type AutoDeliverContext } from '../../couriers/auto-deliver';
import { COURIER_SAID } from '../../couriers/courier-said';
import { AUTO_MARK_WHERE, autoDeliverySettings, autoModeOf, forgetAutoDelivery, isWatched, keepsAsking, type AutoDeliverySettings } from '../../auto-delivery';
import { AGAINST_AR, agreesWithClosed, wordAgainst } from '../../parcel-tracking/word-against';
import { DELIVERY_UNDO_ACTION } from '../../delivery-undo-words';
import { clearMiss, missingHours, recordMiss } from '../../couriers/missing-shipment';
import { isAnOutage, outageReason } from '../../couriers/outage';
import { stampCourierPolled } from '../../couriers/poll-stamp';
import { createNotification } from '../../notification';
import { SHIPPING_STATUS_AR } from '../../shipping-workflow';

/**
 * Asks each integrated courier where its parcels are.
 *
 * A status that would decide whether money is owed is NEVER applied here —
 * isAutoApplicable refuses DELIVERED, RETURNED and CANCELLED, and an
 * unrecognised code maps to null. Those stay a human decision taken against
 * the courier's statement. This job moves parcels along the in-transit
 * states and nothing else.
 *
 * ONE EXCEPTION, THE OWNER'S (26/12): «التسليم التلقائي». Where the owner turned it ON for a courier in a store
 * (`auto-delivery.ts`), the company's «تم التوصيل» is recorded as a delivery through the door «استلم المحدد» itself
 * (`couriers/auto-deliver.ts`) — no amount, every check of that door. Every other word, and every courier left OFF,
 * is exactly as above.
 */
/** Parcels asked about per courier per sweep — the rest wait for the next sweep. */
export const POLL_BATCH = 60;
/** Barcodes asked at once: the first ten tell us whether the courier is reachable at all. */
const POLL_CHUNK = 10;
/**
 * Auto-delivered parcels not yet settled, asked about AFTER the parcels on the road and in a smaller batch of their own — so watching
 * them never delays the question about a parcel still moving.
 */
export const WATCH_BATCH = 20;
/** Item ب — closed orders asked about again per courier per sweep: after the road and after the auto watch, in a batch of their own. */
export const KEEP_ASKING_BATCH = 20;
const SETTLED = ['SETTLED', 'COLLECTED'];

/*
 * WHERE EACH COURIER'S SWEEP STOPPED IS IN THE DATABASE (RV146).
 *
 * `orders.courier_polled_at` is the last time the courier was asked about the parcel. The sweep takes the parcels never
 * asked about first, then the ones asked longest ago — so a courier with more than POLL_BATCH parcels in transit is
 * walked through fairly, and a deploy or a restart no longer sends it back to the same first sixty (the old cursor
 * lived in the process). The stamp is written by raw SQL (couriers/poll-stamp), after the courier answered, for the
 * parcels that were actually asked — never for a courier that did not answer at all.
 */

/**
 * THE TRIAL SWITCH. `COURIER_POLL_DRY_RUN=1` (or `true`): the sweep asks the courier, runs every guard, and writes the
 * result as the job's own sentence — and writes NOTHING else: no status, no stamp, no timeline row, no miss count, no
 * alert. Off by default, so an unset variable is today's behaviour.
 */
export function courierPollIsDryRun(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.COURIER_POLL_DRY_RUN?.trim().toLowerCase();
  return v === '1' || v === 'true';
}

const statusWord = (status: string): string => SHIPPING_STATUS_AR[status as keyof typeof SHIPPING_STATUS_AR] ?? status;

export const syncCourierStatus: JobDefinition = {
  name: 'sync-courier-status',
  everySeconds: 120,
  description: 'تحديث حالات الشحنات من شركات الشحن المرتبطة',
  async run(): Promise<JobResult> {
    const dryRun = courierPollIsDryRun();
    /*
     * THE PLATFORM AND THE ACCOUNT ARE PART OF THE QUESTION.
     *
     * This read only {id, code, name, apiEnabled, companyId}. A courier like «الباشا» is code BASHA on the
     * LogesTechs platform (adapterCode LOGESTECHS) with its account encrypted on its row — so `adapterFor` keyed on
     * BASHA, found no adapter, handed back the manual one, and the courier was skipped on every sweep. Not one Basha
     * status was ever read from their API.
     */
    const providers = await db.deliveryProvider.findMany({
      where: { isActive: true, apiEnabled: true },
      select: {
        id: true, code: true, name: true, apiEnabled: true, companyId: true, storeId: true,
        adapterCode: true, apiConfig: true, apiCredentials: true,
      },
    });

    let applied = 0;
    let missing = 0;
    const skipped: string[] = [];
    const notPolled: string[] = [];
    const unreachable: string[] = [];
    // A trial only: what the sweep would have done, said instead of done.
    const wouldMove: string[] = [];
    let wouldCountMissing = 0;
    // «التسليم التلقائي»: what it did, what its trial would have done, and how many it left for a person.
    let autoDelivered = 0;
    let autoWould = 0;
    // «مرتجع تلقائي» (item أ): the same switch, the company's «راجع».
    let autoReturned = 0;
    let autoWouldReturn = 0;
    let autoReturnHeld = 0;
    let autoHeld = 0;
    let wordChanged = 0;
    // Item ب: closed orders asked about again, and how many of them the company now says the other way round.
    let askedAgain = 0;
    let againstOurs = 0;
    const autoCtx = new Map<string, Promise<AutoDeliverContext>>();
    const ctxFor = (companyId: string) => {
      if (!autoCtx.has(companyId)) autoCtx.set(companyId, autoDeliverContext(companyId));
      return autoCtx.get(companyId)!;
    };

    const autoRead = new Map<string, AutoDeliverySettings>();

    for (const provider of providers) {
      const adapter = adapterFor(provider);
      if (!adapter.automated) {
        // Said, not skipped in silence: «لا تحديثات» read as «nothing moved» when nothing was even asked.
        notPolled.push(provider.name);
        continue;
      }
      // Read fresh once per company per sweep (a press on «مطفي» holds from the next sweep, whatever process cached it); all OFF on any
      // failure — and OFF is exactly today.
      if (!autoRead.has(provider.companyId)) {
        forgetAutoDelivery(provider.companyId);
        autoRead.set(provider.companyId, await autoDeliverySettings(db, provider.companyId));
      }
      const auto: AutoDeliverySettings = autoRead.get(provider.companyId)!;

      /*
       * THE WATCH OVER WHAT IT DELIVERED BY ITSELF — while this courier is ON in its store, and for `watchDays` after it was taken off
       * ON (`isWatched`): turning it off stops new deliveries, not the eye on the ones already made.
       *
       * A parcel the sweep recorded as delivered and that is not settled yet is still asked about for the owner's days — after the
       * parcels on the road, in a batch of its own. A delivered order is NEVER moved by a feed: the company's new word is kept as a line,
       * and when it is something else than «تم التوصيل» (it said «راجع» after all), a red alert goes to the people who can take the
       * delivery back, with the order's number only. «تراجع عن التسليم» stays a person's press. A delivery a person already took back
       * is no longer the sweep's (`none` below).
       */
      const watchAutoDelivered = async (): Promise<string[]> => {
        if (!provider.storeId || !isWatched(auto, provider.id, provider.storeId, new Date())) return [];
        const since = new Date(Date.now() - auto.watchDays * 86_400_000);
        const watched = await db.order.findMany({
          where: {
            companyId: provider.companyId,
            storeId: provider.storeId,
            deliveryProviderId: provider.id,
            trackingNumber: { not: null },
            shippingStatus: 'DELIVERED',
            settlementStatus: { notIn: SETTLED },
            deliveredAt: { gte: since },
            activities: {
              some: { companyId: provider.companyId, ...AUTO_MARK_WHERE },
              none: { companyId: provider.companyId, action: DELIVERY_UNDO_ACTION },
            },
          },
          select: { id: true, trackingNumber: true, shippingStatus: true, companyId: true, storeId: true, orderNumber: true },
          orderBy: [{ courierPolledAt: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }],
          take: WATCH_BATCH,
        });
        if (watched.length === 0) return [];
        const answers: Awaited<ReturnType<typeof adapter.fetchEvents>> = [];
        for (let i = 0; i < watched.length; i += POLL_CHUNK) {
          const chunk = await adapter.fetchEvents(watched.slice(i, i + POLL_CHUNK).map((o) => o.trackingNumber!));
          if (i === 0 && isAnOutage(chunk)) return [];
          answers.push(...chunk);
        }
        await stampCourierPolled(provider.companyId, watched.map((o) => o.id));
        const said = new Map(answers.map((e) => [e.trackingNumber, e]));
        for (const order of watched) {
          const event = said.get(order.trackingNumber!);
          if (!event || event.rawStatus === 'ERROR' || event.status === null) continue;
          if (event.status === 'DELIVERED') {
            // Back to «تم التوصيل» after another word: kept, so the newest line says it and a later «راجع» is a new word again.
            const newest = await db.orderActivity.findFirst({
              where: { companyId: order.companyId, orderId: order.id, action: COURIER_SAID },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              select: { newStatus: true },
            });
            if (newest && newest.newStatus !== 'DELIVERED') {
              await keepWhatTheCourierSaid({ order, event, courierName: provider.name, source: 'POLL', evenIfAgrees: true });
            }
            continue;
          }
          // Said once per new word, not every two minutes: only when a new line was really written (the line's own dedupe decides).
          const wrote = await keepWhatTheCourierSaid({ order, event, courierName: provider.name, source: 'POLL' });
          if (!wrote) continue;
          wordChanged++;
          await createNotification({
            companyId: order.companyId,
            storeId: order.storeId,
            // Whoever can take the delivery back — a person who only follows parcels does not see delivered rows.
            audience: { permission: 'ops.undo_delivery' },
            type: 'SYSTEM_ALERT',
            title: 'الشركة غيّرت كلمتها على طلب تسلّم تلقائي',
            message:
              `الطلب ${order.orderNumber}: ${provider.name} صارت تقول «${statusWord(event.status)}» بعد ما تسلّم تلقائي. ` +
              'الحالة ما تغيّرت — شوفه، وإذا لازم اضغط «تراجع عن التسليم».',
            link: `/ops/tracking?order=${order.orderNumber}`,
          });
        }
        return watched.map((o) => o.id);
      };

      /*
       * «النظام ما بيبطّل يسأل» (item ب) — where the owner turned it on for this courier in its store.
       *
       * An order we closed is still asked about for `keepAskingDays`: «مسلَّم» (or part) that is not settled, and «مرتجع» the returns desk
       * has not counted. After the parcels on the road and after the auto watch, in a batch of its own — it never delays a moving parcel.
       * The STATE NEVER MOVES here. The company's word is kept as a line; when it is AGAINST ours (`wordAgainst`: «راجع» on a delivered
       * order, «تم التوصيل» on a returned one) a red alert goes once per new word to whoever holds the fix that already exists, with the
       * order's number only. What the auto watch asked in this sweep is skipped, so nothing is asked twice in one sweep (by id — a
       * relation filter here would read the company's whole activity table every two minutes); its words dedupe across sweeps.
       */
      const watchClosed = async (alreadyAsked: readonly string[]) => {
        if (!provider.storeId || !keepsAsking(auto, provider.id, provider.storeId)) return;
        const since = new Date(Date.now() - auto.keepAskingDays * 86_400_000);
        const closed = await db.order.findMany({
          where: {
            companyId: provider.companyId,
            storeId: provider.storeId,
            deliveryProviderId: provider.id,
            trackingNumber: { not: null },
            OR: [
              { shippingStatus: { in: ['DELIVERED', 'PARTIALLY_DELIVERED'] }, settlementStatus: { notIn: SETTLED }, deliveredAt: { gte: since } },
              { shippingStatus: 'RETURNED', returnReceipt: { is: null }, returnedAt: { gte: since } },
            ],
            ...(alreadyAsked.length ? { id: { notIn: [...alreadyAsked] } } : {}),
          },
          select: { id: true, trackingNumber: true, shippingStatus: true, companyId: true, storeId: true, orderNumber: true },
          orderBy: [{ courierPolledAt: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }],
          take: KEEP_ASKING_BATCH,
        });
        if (closed.length === 0) return;
        const answers: Awaited<ReturnType<typeof adapter.fetchEvents>> = [];
        for (let i = 0; i < closed.length; i += POLL_CHUNK) {
          const chunk = await adapter.fetchEvents(closed.slice(i, i + POLL_CHUNK).map((o) => o.trackingNumber!));
          if (i === 0 && isAnOutage(chunk)) return;
          answers.push(...chunk);
        }
        await stampCourierPolled(provider.companyId, closed.map((o) => o.id));
        askedAgain += closed.length;
        const said = new Map(answers.map((e) => [e.trackingNumber, e]));
        for (const order of closed) {
          const event = said.get(order.trackingNumber!);
          if (!event || event.rawStatus === 'ERROR' || event.status === null) continue;
          if (agreesWithClosed(order.shippingStatus, event.status)) {
            // Back to our own word after another one: kept, so the newest line says it and a later change is a new word again.
            const newest = await db.orderActivity.findFirst({
              where: { companyId: order.companyId, orderId: order.id, action: COURIER_SAID },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              select: { newStatus: true },
            });
            if (newest && newest.newStatus !== event.status) {
              await keepWhatTheCourierSaid({ order, event, courierName: provider.name, source: 'POLL', evenIfAgrees: true });
            }
            continue;
          }
          // Any other word is kept as a line (the line's own dedupe decides); only a word AGAINST ours is alerted, once per new word.
          const wrote = await keepWhatTheCourierSaid({ order, event, courierName: provider.name, source: 'POLL' });
          const against = wordAgainst(order.shippingStatus, event.status);
          if (!wrote || !against) continue;
          againstOurs++;
          await createNotification({
            companyId: order.companyId,
            storeId: order.storeId,
            // Only those the order sheet would open for (security review).
            orderId: order.id,
            // Whoever holds the fix: «تراجع عن التسليم» and «تراجع عن المرتجع» are both behind this key.
            audience: { permission: 'ops.undo_delivery' },
            type: 'SYSTEM_ALERT',
            title: 'الشركة صارت تقول عكس حالتنا',
            message: `الطلب ${order.orderNumber} (${provider.name}): ${AGAINST_AR[against].line}. شوفه، وإذا لازم اضغط ${AGAINST_AR[against].fix}.`,
            // A returned order is not in the screen's default view, so its link names the state; a delivered one is in it, and a
            // state in the link would refuse a person without the money sight (code review).
            link: order.shippingStatus === 'RETURNED'
              ? `/ops/tracking?order=${encodeURIComponent(order.orderNumber)}&status=RETURNED`
              : `/ops/tracking?order=${encodeURIComponent(order.orderNumber)}`,
          });
        }
      };
      const afterTheRoad = async () => {
        const asked = await watchAutoDelivered().catch((e) => {
          console.error('sync-courier-status: the watch over auto-delivered parcels failed:', (e as { code?: string } | null)?.code ?? 'unknown');
          return [] as string[];
        });
        await watchClosed(asked).catch((e) => console.error('sync-courier-status: asking again about closed orders failed:', (e as { code?: string } | null)?.code ?? 'unknown'));
      };

      // One read, its `where` written in place: a-bench-is-not-the-business finds this site by reading it.
      // Never asked first (null), then asked longest ago; `id` only breaks a tie so the order is the same every time.
      const inTransit = await db.order.findMany({
        where: {
          companyId: provider.companyId,
          deliveryProviderId: provider.id,
          trackingNumber: { not: null },
          shippingStatus: { in: ['READY_FOR_PICKUP', 'SHIPPED', 'OUT_FOR_DELIVERY', 'FAILED_DELIVERY'] },
        },
        select: {
          id: true, trackingNumber: true, shippingStatus: true, companyId: true, storeId: true,
          orderNumber: true, trackingMissCount: true, trackingMissingSince: true,
          trackingMissingAlertedAt: true,
          // Read so the status's own timestamp is stamped when it is still empty (apply-event).
          shippedAt: true, outForDeliveryAt: true, failedAt: true,
        },
        orderBy: [{ courierPolledAt: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }],
        take: POLL_BATCH,
      });
      if (inTransit.length === 0) {
        if (!dryRun) await afterTheRoad();
        continue;
      }

      /*
       * IS THE COURIER THERE AT ALL?
       *
       * The first chunk decides. When every barcode in it (two or more) answers with an error, the courier is down
       * or our account is refused — that is not sixty lost parcels, and counting it as sixty misses would raise
       * sixty «مفقودة» alerts after three sweeps. The courier is skipped and named; nothing is recorded as missing.
       * The error class each answer carries says WHY, so the name comes with its reason (couriers/outage).
       */
      const events: Awaited<ReturnType<typeof adapter.fetchEvents>> = [];
      let reachable = true;
      for (let i = 0; i < inTransit.length; i += POLL_CHUNK) {
        const chunk = await adapter.fetchEvents(inTransit.slice(i, i + POLL_CHUNK).map((o) => o.trackingNumber!));
        if (i === 0 && isAnOutage(chunk)) {
          reachable = false;
          unreachable.push(`${provider.name} (${outageReason(chunk)})`);
          break;
        }
        events.push(...chunk);
      }
      // Nothing was learned, so nothing is stamped: the same parcels are asked again as soon as it answers.
      if (!reachable) continue;
      // It answered, so these parcels HAVE been asked, whatever it said about each. Not in a trial.
      if (!dryRun) await stampCourierPolled(provider.companyId, inTransit.map((o) => o.id));
      const byBarcode = new Map(events.map((e) => [e.trackingNumber, e]));

      for (const order of inTransit) {
        const event = byBarcode.get(order.trackingNumber!);

        // NOTHING CAME BACK, OR AN ERROR DID.
        //
        // This used to be a `continue` — the parcel was asked about again
        // in two minutes, and again, for ever, while it sat in SHIPPED and
        // nobody knew. Three misses in a row, with every other barcode in
        // the same sweep answering, is a parcel that is not there.
        if (!event || event.rawStatus === 'ERROR') {
          // A trial counts the miss and does not record it: a recorded miss is what raises the alert.
          if (dryRun) {
            wouldCountMissing++;
            continue;
          }
          const outcome = await recordMiss(db, order);
          if (outcome.alertNow) {
            missing++;
            const hours = missingHours(order.trackingMissingSince ?? new Date());
            await createNotification({
              companyId: order.companyId,
              storeId: order.storeId,
              audience: { permission: 'ops.track' },
              type: 'SYSTEM_ALERT',
              title: 'شحنة مفقودة عند شركة الشحن',
              message:
                `الطلب ${order.orderNumber} بباركود ${order.trackingNumber} — ` +
                `${provider.name} لا تعرفه منذ ${hours} ساعة. لم تعد تُستعلَم بصمت.`,
              // The NUMBER, not the id: the tracking screen searches by
              // number, reference, barcode, customer and phone, and an id
              // matches none of them — so this link used to land on every
              // parcel in the store instead of the lost one.
              link: `/ops/tracking?order=${order.orderNumber}`,
            });
          }
          continue;
        }

        // It answered, so it is not missing — and a barcode that goes
        // missing, comes back and goes again is two incidents, the second
        // as worth shouting about as the first.
        if (!dryRun && (order.trackingMissCount > 0 || order.trackingMissingAlertedAt)) {
          await clearMiss(db, order);
        }

        // The one gate a courier's word goes through (the webhook that shared it is cancelled) — see couriers/apply-event.
        const outcome = await applyCourierEvent({
          order,
          event,
          courierName: provider.name,
          source: 'POLL',
          dryRun,
        });
        if (outcome === 'APPLIED') {
          applied++;
          if (dryRun) wouldMove.push(`${order.orderNumber}: ${statusWord(order.shippingStatus)} ← ${statusWord(event.status ?? event.rawStatus)}`);
        } else if (outcome === 'NOT_AUTO_APPLICABLE') {
          /*
           * «التسليم التلقائي» — «تم التوصيل» ONLY, and only where the owner turned it on for this courier in this store. The word was
           * just kept as the parcel's newest line; the door decides the rest. Not under the poll's own trial switch: that one writes
           * no line, so there is no word to judge.
           */
          // Only the courier's own store: a switch left behind by a courier that moved to another store delivers nothing.
          // «مرتجع تلقائي» (item أ): the company's «راجع» rides the same switch — a return through the same door, stock untouched.
          const wanted = event.status === 'DELIVERED' || event.status === 'RETURNED' ? event.status : null;
          const mode = wanted && !dryRun && provider.storeId && provider.storeId === order.storeId ? autoModeOf(auto, provider.id, order.storeId) : 'OFF';
          if (wanted && mode !== 'OFF' && order.storeId) {
            const done = await autoDeliverParcel({
              companyId: provider.companyId, storeId: order.storeId, order, liveStatus: event.status,
              mode, settings: auto, ctx: await ctxFor(provider.companyId), now: new Date(),
              ...(wanted === 'RETURNED' ? { wanted } : {}),
            });
            if (done.kind === 'DELIVERED') autoDelivered++;
            else if (done.kind === 'WOULD_DELIVER') autoWould++;
            else if (done.kind === 'RETURNED') autoReturned++;
            else if (done.kind === 'WOULD_RETURN') autoWouldReturn++;
            else if (wanted === 'RETURNED') autoReturnHeld++;
            else autoHeld++;
            // Only a recorded delivery or return leaves the count of words that need a person: a trial and a hold still need one, as today.
            if (done.kind === 'DELIVERED' || done.kind === 'RETURNED') continue;
          }
          skipped.push(event.rawStatus);
        }
      }
      if (!dryRun) await afterTheRoad();
    }

    if (dryRun) {
      // A trial writes nothing but this sentence, and `processed` stays 0: nothing was processed.
      const shown = wouldMove.slice(0, 10).join('، ') + (wouldMove.length > 10 ? '، …' : '');
      const trial = [
        `تجربة بلا كتابة: كان سيُحدَّث ${applied} شحنة${shown ? ` (${shown})` : ''}`,
        skipped.length ? `${skipped.length} حالة تحتاج قراراً بشرياً` : null,
        wouldCountMissing ? `${wouldCountMissing} شحنة لم تردّ عنها الشركة` : null,
        notPolled.length ? `لا يُستطلع: ${notPolled.join('، ')}` : null,
      ].filter(Boolean);
      if (unreachable.length) {
        throw new Error(`تعذّر الوصول إلى ${unreachable.join('، ')} — تجربة بلا كتابة. ${trial.join(' · ')}`.trim());
      }
      return { processed: 0, detail: trial.join(' · ') };
    }

    const notes = [
      applied ? `حُدِّث ${applied} شحنة` : null,
      autoDelivered ? `تسلّم تلقائي: ${autoDelivered}` : null,
      autoWould ? `تجربة التسليم التلقائي: كان رح يتسلّم ${autoWould}` : null,
      autoReturned ? `مرتجع تلقائي: ${autoReturned}` : null,
      autoWouldReturn ? `تجربة المرتجع التلقائي: كان رح يصير مرتجع ${autoWouldReturn}` : null,
      wordChanged ? `${wordChanged} طلب تسلّم تلقائي والشركة غيّرت كلمتها` : null,
      askedAgain ? `رجع سأل عن ${askedAgain} طلب مسكّر` : null,
      againstOurs ? `${againstOurs} منها الشركة صارت تقول عكس حالتنا` : null,
      skipped.length ? `${skipped.length} حالة تحتاج قراراً بشرياً` : null,
      // Already inside the count above — said as «of which», not added twice.
      autoHeld ? `منها ${autoHeld} «تم التوصيل» ما مشي تلقائي` : null,
      autoReturnHeld ? `منها ${autoReturnHeld} «راجع» ما مشي تلقائي` : null,
      missing ? `${missing} شحنة مفقودة عند الشركة` : null,
      notPolled.length ? `لا يُستطلع: ${notPolled.join('، ')} — حسابها عند الشركة غير مكتمل أو غير مقروء` : null,
    ].filter(Boolean);

    // The other couriers' work is already written; the run is marked failed so the worker backs off and the jobs
    // screen says which courier could not be reached.
    if (unreachable.length) {
      throw new Error(`تعذّر الوصول إلى ${unreachable.join('، ')} — لم يُعَدّ أي طرد مفقوداً. ${notes.join(' · ')}`.trim());
    }

    return { processed: applied + autoDelivered + autoReturned, detail: notes.join(' · ') || 'لا تحديثات' };
  },
};
