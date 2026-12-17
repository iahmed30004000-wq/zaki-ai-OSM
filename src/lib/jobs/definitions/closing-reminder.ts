import { db } from '../../db';
import type { JobDefinition, JobResult } from '../runner';
import { blockingClosing } from '../../wallets';
import { createNotification } from '../../notification';
import { localDay, zoneOf } from '../../eod-report';

/**
 * Reminds that a wallet's day has not been counted, and says plainly when an
 * earlier unexplained difference is blocking today's close.
 */
export const closingReminder: JobDefinition = {
  name: 'closing-reminder',
  everySeconds: 86_400,
  // Before people leave. A reminder to count the drawer that arrives
  // after everyone has gone home is a reminder about tomorrow.
  at: '16:45',
  description: 'تذكير بالإغلاق اليومي لكل محفظة',
  async run({ now }): Promise<JobResult> {
    let pending = 0;
    let skipped = 0;
    let lastError: unknown = null;
    /** A failure that is not the wallet's own zone (the database, a write): the run fails at the end so it is tried again (F-45). */
    let transient: unknown = null;

    // Only wallets that belong to a store. The closing screen lists the
    // wallets of the store you are in, so a reminder about a wallet with no
    // store is one nobody can act on — and it reached every cash-holder in
    // the company, in every country.
    const wallets = await db.wallet.findMany({
      where: { isActive: true, storeId: { not: null } },
      select: { id: true, name: true, companyId: true, storeId: true, country: { select: { timezone: true } } },
    });

    for (const wallet of wallets) {
      // Each wallet on its own. A wallet whose ZONE cannot be read is skipped and counted (F-37): trying again would not
      // read it either. Any other failure (the database, a write) lets the other wallets be reminded, then fails the run at
      // the end, so the runner tries it again the same day (F-45); «already told» is per wallet per day, so nobody is told
      // twice.
      let day: Date;
      try {
        // The day is the wallet's STORE day (F-37, A-076), keyed as the closing's calendar date is stored: between 00:00
        // and 03:00 in Amman the UTC date is still yesterday, and the reminder asked about a day already gone.
        day = new Date(`${localDay(now, zoneOf(wallet.country))}T00:00:00.000Z`);
      } catch (error) {
        skipped++;
        lastError = error;
        continue;
      }
      try {
        const closing = await db.dailyClosing.findUnique({
          where: { walletId_date: { walletId: wallet.id, date: day } },
          select: { id: true, status: true },
        });
        if (closing?.status === 'APPROVED') continue;

        const blocker = await blockingClosing(db, wallet.id, day);
        pending++;

        // Once per WALLET per day, keyed on the wallet's id carried in the
        // link. Keying on the name failed twice over: «نقد» matched the
        // message of «نقد: فرع», and two wallets may share a name.
        const link = `/finance/closing?wallet=${wallet.id}`;
        const already = await db.notification.findFirst({
          where: {
            companyId: wallet.companyId,
            storeId: wallet.storeId,
            type: 'CLOSING_DUE',
            link,
            createdAt: { gte: day },
          },
          select: { id: true },
        });
        if (already) continue;

        // To whoever counts the cash (finance.cashbox, the closing screen's
        // own gate) and can enter the wallet's store.
        await createNotification({
          companyId: wallet.companyId,
          storeId: wallet.storeId,
          audience: { permission: 'finance.cashbox' },
          title: 'الإغلاق اليومي',
          message: blocker
            ? `${wallet.name}: إغلاق سابق بفرق غير مفسَّر يمنع إغلاق اليوم`
            : `${wallet.name}: لم يُسجَّل جرد اليوم بعد`,
          type: 'CLOSING_DUE',
          link,
        });
      } catch (error) {
        skipped++;
        lastError = error;
        transient = error;
      }
    }
    // Not one wallet could be read, or one failed for a reason other than its zone: the runner must see the run fail, so
    // it is tried again (the wallets already told today are not told again).
    if (skipped > 0 && skipped === wallets.length) throw lastError;
    if (transient) throw transient;

    const said = pending ? `${pending} محفظة بانتظار الإغلاق` : 'كل المحافظ مغلقة';
    return { processed: pending, detail: skipped ? `${said} · تعذّر فحص ${skipped} محفظة` : said };
  },
};
