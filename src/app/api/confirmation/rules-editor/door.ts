import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext, type GeoContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { rateLimit } from '@/lib/rate-limit';
import { requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { engineAt, readEngineDocument, type EngineStoreDocument } from '@/lib/confirmation-center/rules-engine/storage';

/**
 * THE GUARDS EVERY READ DOOR OF THE EDITOR GOES THROUGH (RE3b), in one order so no door can forget one:
 *   1. `requireContext` (a tenant and a store) and `requireRulesView` — `confirmation.rules_view`, NOTHING more: a supervisor without `users.view` or `rules_edit` is answered, not refused;
 *   2. a rate limit per person and per door;
 *   3. a store is selected;
 *   4. the engine document of THIS store is readable — otherwise an honest 409, no data, never a throw;
 *   5. `editor.enabled` (main's one switch, RE3a) is ON in the document in force of THIS store — read from the very document step 4 read (same fail-closed, not-cached rule as `rulesEditorOn`, one read
 *      instead of two) — otherwise 404 `EDITOR_OFF`, and nothing else is read.
 * A caller that gets `refusal` returns it as the answer; otherwise it holds the viewer, the context and the stored document. Reading only: nothing here writes, audits or reads an order.
 */
const READS_PER_WINDOW = 60;
const WINDOW_MS = 60_000;
export const TOO_MANY_AR = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
export const STORE_AR = 'اختار متجر من فوق أول.';
export const EDITOR_OFF_AR = 'المحرر الجديد مش مفعّل لهالمتجر.';
export const UNREADABLE_AR = 'قواعد المحرك الجديد المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فما بنعرضها ولا بنكتب فوقها. راجع المبرمج.';

export const refuse = (status: number, code: string, errorAr: string, headers?: Record<string, string>) =>
  NextResponse.json({ error: errorAr, errorAr, code }, { status, ...(headers ? { headers } : {}) });

export interface OpenDoor {
  ctx: GeoContext;
  viewer: Awaited<ReturnType<typeof requireRulesView>>;
  stored: EngineStoreDocument | null;
  /** Who may change what the door shows — the owner's key, asked of the viewer; never a requirement to read. */
  canEdit: boolean;
  canReadPeople: boolean;
}

export async function openEditorDoor(door: string): Promise<{ refusal: NextResponse } | { refusal: null; open: OpenDoor }> {
  const ctx = await requireContext();
  const viewer = await requireRulesView();
  const limit = rateLimit(`confirmation-rules-editor-${door}:${ctx.user.id}`, READS_PER_WINDOW, WINDOW_MS);
  if (!limit.allowed) return { refusal: refuse(429, 'RATE_LIMITED', TOO_MANY_AR, { 'Retry-After': String(limit.retryAfterSec) }) };
  if (!ctx.storeId) return { refusal: refuse(400, 'STORE_REQUIRED', STORE_AR) };

  const { doc, unreadable } = await readEngineDocument(db, ctx.companyId, ctx.storeId);
  if (unreadable) return { refusal: refuse(409, 'ENGINE_UNREADABLE', UNREADABLE_AR) };
  if (engineAt(doc, Date.now()).inForce.editor?.enabled !== true) return { refusal: refuse(404, 'EDITOR_OFF', EDITOR_OFF_AR) };

  return { refusal: null, open: { ctx, viewer, stored: doc, canEdit: can(viewer, 'confirmation.rules_edit'), canReadPeople: can(viewer, 'users.view') } };
}
