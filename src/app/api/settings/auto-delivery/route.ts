import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { zodMessage } from '@/lib/zod-message';
import { courierScope } from '@/lib/couriers/scope';
import {
  AUTO_DELIVERY_LIMITS,
  AUTO_MODES,
  autoDeliverySettings,
  autoModeOf,
  forgetAutoDelivery,
  keepsAsking,
  saveAutoDelivery,
  type AutoDeliverySettings,
} from '@/lib/auto-delivery';

/**
 * GET/PUT /api/settings/auto-delivery — «التسليم التلقائي» (`lib/auto-delivery.ts`), from the courier's window on «شركات الشحن».
 *
 * GET `?providerId=` — this courier's mode in THIS store, and the owner's three numbers. Seen by whoever opens the settings
 * (`settings.view`).
 * PUT — `{ providerId, mode }` and/or the numbers. Turned by `settings.manage`, the box the owner holds for the company's keys, and —
 * since ON records deliveries by itself — `ops.deliver` too for anything but OFF. The numbers are the company's, so only somebody who
 * sees every store changes them. Every change is in the audit log, with what it was before.
 *
 * The courier must be one of THIS store's (`courierScope`); another store's id is not found. The store is the session's, never the body's.
 */

function view(s: AutoDeliverySettings, providerId: string | null, storeId: string) {
  return {
    mode: providerId ? autoModeOf(s, providerId, storeId) : 'OFF',
    delayMinutes: s.delayMinutes,
    watchDays: s.watchDays,
    announceWithinHours: s.announceWithinHours,
    // Item ب — «النظام ما بيبطّل يسأل»: this courier in this store, and the company's days.
    keepAsking: providerId ? keepsAsking(s, providerId, storeId) : false,
    keepAskingDays: s.keepAskingDays,
  };
}

const NOT_FOUND_AR = 'شركة الشحن مش من شركات هالمتجر';
const NUMBERS_AR = 'الأرقام لكل المتاجر سوا — بيغيّرها بس اللي بيشوف كل المتاجر';

export async function GET(req: Request) {
  try {
    const { companyId, storeId, seesAllStores } = await requireContext();
    await requirePermission('settings.view');
    const providerId = new URL(req.url).searchParams.get('providerId');
    if (providerId) {
      const found = await db.deliveryProvider.findFirst({ where: { id: providerId, ...courierScope(companyId, storeId) }, select: { id: true } });
      if (!found) return NextResponse.json({ error: NOT_FOUND_AR, errorAr: NOT_FOUND_AR }, { status: 404 });
    }
    forgetAutoDelivery(companyId);
    return NextResponse.json({ auto: view(await autoDeliverySettings(db, companyId), providerId, storeId), numbersEditable: !!seesAllStores });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

const schema = z
  .object({
    providerId: z.string().uuid().optional(),
    mode: z.enum(AUTO_MODES).optional(),
    delayMinutes: z.number().int().min(AUTO_DELIVERY_LIMITS.delayMinutes.min).max(AUTO_DELIVERY_LIMITS.delayMinutes.max).optional(),
    watchDays: z.number().int().min(AUTO_DELIVERY_LIMITS.watchDays.min).max(AUTO_DELIVERY_LIMITS.watchDays.max).optional(),
    announceWithinHours: z.number().int().min(AUTO_DELIVERY_LIMITS.announceWithinHours.min).max(AUTO_DELIVERY_LIMITS.announceWithinHours.max).optional(),
    keepAsking: z.boolean().optional(),
    keepAskingDays: z.number().int().min(AUTO_DELIVERY_LIMITS.keepAskingDays.min).max(AUTO_DELIVERY_LIMITS.keepAskingDays.max).optional(),
  })
  .strict()
  .refine((b) => !!b.providerId === (!!b.mode || b.keepAsking !== undefined), { message: 'الوضع و«يضل يسأل» بدّهن شركة الشحن، وشركة الشحن بدّها واحد منهن' })
  .refine((b) => Object.keys(b).length > 0, { message: 'ما في شي يتغيّر' });

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId, seesAllStores } = await requireContext();
    await requirePermission('settings.manage');
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      const errorAr = zodMessage(parsed.error);
      return NextResponse.json({ error: errorAr, errorAr, code: 'INVALID_AUTO_DELIVERY' }, { status: 400 });
    }
    const b = parsed.data;
    // Turning it on records deliveries: whoever does it must be allowed to record one by hand too.
    if (b.mode && b.mode !== 'OFF') await requirePermission('ops.deliver');
    // The three numbers are the company's, for every store: only somebody who sees every store changes them.
    const numbers = b.delayMinutes !== undefined || b.watchDays !== undefined || b.announceWithinHours !== undefined || b.keepAskingDays !== undefined;
    if (numbers && !seesAllStores) {
      return NextResponse.json({ error: NUMBERS_AR, errorAr: NUMBERS_AR, code: 'AUTO_DELIVERY_NUMBERS_COMPANY_WIDE' }, { status: 403 });
    }
    if (b.providerId) {
      const found = await db.deliveryProvider.findFirst({ where: { id: b.providerId, ...courierScope(companyId, storeId) }, select: { id: true } });
      if (!found) return NextResponse.json({ error: NOT_FOUND_AR, errorAr: NOT_FOUND_AR }, { status: 404 });
    }

    // «Before» is read under the same row lock as the write: two presses at once each log what they really replaced.
    const { before, after: saved } = await saveAutoDelivery(companyId, { ...b, storeId });

    await logAudit({
      companyId,
      userId: user.id,
      action: 'AUTO_DELIVERY_CHANGED',
      entity: 'Company',
      entityId: companyId,
      previousData: { ...view(before, b.providerId ?? null, storeId), providerId: b.providerId ?? null, storeId },
      newData: { ...view(saved, b.providerId ?? null, storeId), providerId: b.providerId ?? null, storeId },
    });

    return NextResponse.json({ auto: view(saved, b.providerId ?? null, storeId) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
