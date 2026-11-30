import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, hasFullAccess, requirePermission } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { findConflicts } from '@/lib/confirmation-center/conflicts';
import { readDeskAgents, readOfferPrices } from '@/lib/confirmation-center/desk-context';
import { CENTER_MODES, CENTER_SETTINGS_TODAY, MANUAL_SUB_MODES, type CenterMode, type CenterSettings, type ManualSubMode } from '@/lib/confirmation-center/settings-model';
import { requireModeSwitch } from '@/lib/confirmation-center/rules-doors';
import { CenterUnreadable, centerAt, changeStoreCenter, readStoreCenter } from '@/lib/confirmation-center/store-settings';
import { versionedAfterSave } from '@/lib/versioned-settings';
import { modeSince } from './since';

/**
 * GET/PUT /api/confirmation/distribution/mode — the store's ONE distribution mode for «التوزيع»: MANUAL (sub-mode A the supervisor distributes · B the agents
 * pick), RULES, or AI. It moves ONLY `mode` and `manualSubMode` of the store's centre settings, through the same document, the same row lock and the same
 * conflicts validator as `/api/settings/confirmation-center`: every saved rule is kept byte for byte, and the girls' flow is not touched.
 *
 *  · GET → the mode in force, since when, whether the viewer may switch, and what refuses AI to this viewer (no full access). Asked by `confirmation.rules_view`,
 *          or by `confirmation.supervise` AND `team.monitor` (the supervisor's strip) — never by a confirmation agent.
 *  · PUT { mode, manualSubMode?, confirm: true } → `confirmation.rules_view` AND `confirmation.mode_switch`, both before anything is read. `confirm` is the UI's
 *          explicit confirm step: without it, 400 and nothing is written. The validator judges the result (409 `RULE_CONFLICTS`, nothing stored): Moving INTO
 *          AI needs full access as well (owner / admin): 403, nothing stored, no audit row. It starts NOW. While a rules change waits for its moment the switch
 *          is refused (409), because a switch now would replace what the owner saved. One audit row per switch: who, when, the store, from and to.
 */

const WINDOW_MS = 60_000;
const READS = 60;
const SWITCHES = 10;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const CONFLICTS_AR = 'ما انبدّل الوضع: في تعارض بالقواعد.';
const UNREADABLE_AR = 'إعدادات هالمتجر المحفوظة مش مفهومة لهالنسخة من النظام، فما بنكتب فوقها. راجع المبرمج.';
const PENDING_AR = 'في تعديل على القواعد مستني وقته. ألغيه أو استنّى لحد ما يبدأ، وبعدها بدّل الوضع.';
const BAD_MODE_AR = 'الوضع لازم يكون «يدوي» أو «بالقواعد» أو «ذكي».';
const BAD_SUB_AR = 'اليدوي: «المشرف بيوزّع» أو «البنات بيختاروا».';
const CONFIRM_AR = 'تبديل الوضع بدو تأكيد صريح. ما انبدّل إشي.';
const STORE_AR = 'اختار متجر من فوق أول.';
const SWITCH_KEY = 'confirmation.mode_switch';

function refuse(status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });
}

function limited(key: string, max: number) {
  const limit = rateLimit(key, max, WINDOW_MS);
  return limit.allowed ? null : NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
}

/** Switching a store INTO the smart mode is the owner's / an admin's (full access) — `mode_switch` alone moves MANUAL ↔ RULES and away from AI. */
const AI_FORBIDDEN_AR = 'تحويل المتجر للوضع الذكي بدو صلاحية كاملة (المالك أو الأدمن). ما انبدّل إشي.';

/** What the UI shows beside «ذكي» for a viewer who may not switch into it; null for one who may. */
const aiRefusal = (viewerHasFullAccess: boolean): string | null => (viewerHasFullAccess ? null : AI_FORBIDDEN_AR);

const answer = (storeId: string, rule: CenterSettings, since: string | null, pendingRules: boolean, canSwitch: boolean, unreadable: boolean, aiRefusedAr: string | null) => ({
  mode: { storeId, mode: rule.mode, manualSubMode: rule.manualSubMode, since, pendingRules, canSwitch, unreadable, aiRefusedAr },
});

export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    let viewer;
    try {
      viewer = await requirePermission('confirmation.rules_view');
    } catch {
      await requirePermission('confirmation.supervise');
      viewer = await requirePermission('team.monitor');
    }
    const slow = limited(`distribution-mode:${user.id}`, READS);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);

    const now = Date.now();
    const { doc, unreadable } = await readStoreCenter(db, companyId, storeId);
    const at = centerAt(doc, now);
    return NextResponse.json(answer(storeId, at.rule, modeSince(doc, now), at.pending !== null, can(viewer, SWITCH_KEY) && can(viewer, 'confirmation.rules_view'), unreadable, aiRefusal(hasFullAccess(viewer))));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const switcher = await requireModeSwitch();
    const slow = limited(`distribution-mode-switch:${user.id}`, SWITCHES);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);

    const body = (await req.json().catch(() => null)) as { mode?: unknown; manualSubMode?: unknown; confirm?: unknown } | null;
    const mode = (CENTER_MODES as readonly unknown[]).includes(body?.mode) ? (body!.mode as CenterMode) : null;
    if (!mode) return refuse(400, 'INVALID_MODE', BAD_MODE_AR, { field: 'mode' });
    if (body?.manualSubMode !== undefined && !(MANUAL_SUB_MODES as readonly unknown[]).includes(body.manualSubMode)) return refuse(400, 'INVALID_SUB_MODE', BAD_SUB_AR, { field: 'manualSubMode' });
    const wantedSub = body?.manualSubMode as ManualSubMode | undefined;
    if (body?.confirm !== true) return refuse(400, 'CONFIRM_REQUIRED', CONFIRM_AR, { field: 'confirm' });

    const agents = await readDeskAgents(companyId, storeId, country);
    // The offers the stored rules name, read before the lock: the validator judges the result with the same prices the settings door uses.
    const seen = await readStoreCenter(db, companyId, storeId);
    const offers = await readOfferPrices(companyId, seen.doc ? [seen.doc.current, ...seen.doc.previous.map((p) => p.rule)].flatMap((s) => s.winback?.discounts.map((d) => d.offerId) ?? []) : []);
    const now = Date.now();
    let from: CenterSettings = CENTER_SETTINGS_TODAY;
    let to: CenterSettings = CENTER_SETTINGS_TODAY;
    let outcome = 'SAME' as 'SAME' | 'PENDING' | 'CONFLICTS' | 'SWITCHED' | 'AI_FORBIDDEN';
    let conflicts: ReturnType<typeof findConflicts> = [];
    const { written, doc } = await changeStoreCenter(companyId, storeId, (stored) => {
      const at = centerAt(stored, now);
      from = at.rule;
      to = { ...at.rule, mode, manualSubMode: wantedSub ?? at.rule.manualSubMode };
      if (to.mode === from.mode && to.manualSubMode === from.manualSubMode) return (outcome = 'SAME'), null;
      if (to.mode === 'AI' && from.mode !== 'AI' && !hasFullAccess(switcher)) return (outcome = 'AI_FORBIDDEN'), null;
      if (at.pending) return (outcome = 'PENDING'), null;
      conflicts = findConflicts(to, { agents, offers });
      if (conflicts.length > 0) return (outcome = 'CONFLICTS'), null;
      outcome = 'SWITCHED';
      return versionedAfterSave(stored, { rule: to, effectiveAt: new Date(now), byUserId: user.id }, now, CENTER_SETTINGS_TODAY);
    });

    if (outcome === 'AI_FORBIDDEN') return refuse(403, 'AI_MODE_NEEDS_FULL_ACCESS', AI_FORBIDDEN_AR, { field: 'mode' });
    if (outcome === 'PENDING') return refuse(409, 'RULES_CHANGE_PENDING', PENDING_AR);
    if (outcome === 'CONFLICTS') return refuse(409, 'RULE_CONFLICTS', CONFLICTS_AR, { conflicts });
    if (written) {
      await logAudit({
        companyId, userId: user.id, action: 'CONFIRMATION_MODE_SWITCHED', entity: 'Store', entityId: storeId,
        previousData: { mode: from.mode, manualSubMode: from.manualSubMode },
        newData: { storeId, modeFrom: from.mode, modeTo: to.mode, manualSubModeFrom: from.manualSubMode, manualSubModeTo: to.manualSubMode },
      });
    }
    const at = centerAt(doc, now);
    return NextResponse.json({ ...answer(storeId, at.rule, modeSince(doc, now), at.pending !== null, true, false, aiRefusal(hasFullAccess(switcher))), changed: written });
  } catch (error) {
    if (error instanceof CenterUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}
