import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext, type GeoContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { rateLimit } from '@/lib/rate-limit';
import { requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { readEngineDocument, type EngineStoreDocument } from '@/lib/confirmation-center/rules-engine/storage';

/**
 * THE GUARDS OF THE ENGINE'S TWO READ-SIDE DOORS (RE3f: `day-table`, `check`), in one order so neither can forget one: a tenant and a store · `confirmation.rules_view` and nothing more (a
 * supervisor who reads and does not edit is answered) · a rate limit per person and per door · a store is selected · the stored document is readable (otherwise an honest 409, no data).
 * Reading only: nothing here writes, audits or reads an order. Staff names follow the sibling door — only with `users.view`.
 */
const READS_PER_WINDOW = 60;
const WINDOW_MS = 60_000;
const TOO_MANY_AR = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const STORE_AR = 'اختار متجر من فوق أول.';
const UNREADABLE_AR = 'قواعد المحرك الجديد المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فما بنعرضها ولا بنكتب فوقها. راجع المبرمج.';

export const refuse = (status: number, code: string, errorAr: string, headers?: Record<string, string>) =>
  NextResponse.json({ error: errorAr, errorAr, code }, { status, ...(headers ? { headers } : {}) });

export interface OpenReadDoor {
  ctx: GeoContext & { storeId: string };
  stored: EngineStoreDocument | null;
  canEdit: boolean;
  seesNames: boolean;
}

/** `reads`: how many answers a person gets per minute from this door (the heavy ones ask for fewer). */
export async function openReadDoor(door: string, opts: { reads?: number } = {}): Promise<{ refusal: NextResponse } | { refusal: null; open: OpenReadDoor }> {
  const ctx = await requireContext();
  const viewer = await requireRulesView();
  const limit = rateLimit(`confirmation-rules-engine-${door}:${ctx.user.id}`, opts.reads ?? READS_PER_WINDOW, WINDOW_MS);
  if (!limit.allowed) return { refusal: refuse(429, 'RATE_LIMITED', TOO_MANY_AR, { 'Retry-After': String(limit.retryAfterSec) }) };
  if (!ctx.storeId) return { refusal: refuse(400, 'STORE_REQUIRED', STORE_AR) };
  const { doc, unreadable } = await readEngineDocument(db, ctx.companyId, ctx.storeId);
  if (unreadable) return { refusal: refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR) };
  return { refusal: null, open: { ctx: { ...ctx, storeId: ctx.storeId }, stored: doc, canEdit: can(viewer, 'confirmation.rules_edit'), seesNames: can(viewer, 'users.view') } };
}
