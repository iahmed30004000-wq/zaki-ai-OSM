import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { nextWorkStart } from '@/lib/confirmation-rule-settings';
import { requireRulesEdit, requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { readDoorContext } from '@/lib/confirmation-center/rules-engine/door-context';
import { DEFAULT_RULE_PREFIX, defaultRules, installDefaults, isDefaultVersion } from '@/lib/confirmation-center/rules-engine/defaults';
import { EMPTY_ENGINE_DOCUMENT } from '@/lib/confirmation-center/rules-engine/model';
import { EngineUnreadable, describeChange, readEngineDocument } from '@/lib/confirmation-center/rules-engine/storage';

/**
 * GET/POST /api/settings/confirmation-center/rules-engine/defaults — THE DEFAULT RULES, FOR THE CURRENT STORE (P5a). The default rules are DATA (`defaults.ts`): this door only shows them
 * and, when the owner asks from the editor, writes them to the store through the guard as one new version. Nothing writes them by itself, and nothing here moves the engine switch.
 *
 *  · GET  (`confirmation.rules_view`) → the default rules the store can have (`rules`), whether they can be installed now (`canInstall`: the store has written no rule, no plan, no
 *         assignment), and whether the version in force IS the default set (`isDefault` → the label «افتراضي»).
 *  · POST (`rules_view` + `rules_edit`) → installs them for a store that has written nothing: 200 `{ installed: true }`; for a store that has anything: 200 `{ installed: false,
 *         reason: 'HAS_RULES' }` and NOTHING is written (never an overwrite); a guard conflict is 409 `RULE_CONFLICTS`; an unreadable stored value is 409 `CENTER_UNREADABLE`. Calling it
 *         twice installs once. One audit row (`RULES_ENGINE_CHANGED`, `did: 'DEFAULTS_INSTALLED'`): who, the store, and the rules by count and name — no customer field.
 */

const PER_WINDOW = 30;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const STORE_AR = 'اختار متجر من فوق أول.';
const UNREADABLE_AR = 'قواعد المحرك الجديد المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فما بنكتب فوقها. راجع المبرمج.';
const CONFLICTS_AR = 'في تعارض بالقواعد الافتراضية مع وضع المتجر، فما انحفظ إشي.';
const HAS_RULES_AR = 'المتجر عنده قواعد محفوظة، فما بنكتب فوقها. الافتراضية بتنزل لمتجر ما كتب إشي.';

const refuse = (status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) => NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });
const limited = (key: string) => {
  const limit = rateLimit(key, PER_WINDOW, WINDOW_MS);
  return limit.allowed ? null : NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
};

export async function GET(): Promise<Response> {
  try {
    const { user, companyId, storeId } = await requireContext();
    const viewer = await requireRulesView();
    const slow = limited(`confirmation-rules-engine-defaults:${user.id}`);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);
    const stored = await readEngineDocument(db, companyId, storeId);
    const latest = stored.doc?.current ?? EMPTY_ENGINE_DOCUMENT;
    const empty = latest.rules.length === 0 && latest.plans.length === 0 && latest.assignments.length === 0;
    return NextResponse.json({
      defaults: { rules: defaultRules().map((r) => ({ id: r.id, nameAr: r.nameAr, section: r.section ?? null, trigger: r.trigger ?? 'PULL' })), prefix: DEFAULT_RULE_PREFIX },
      canInstall: !stored.unreadable && empty,
      isDefault: !stored.unreadable && isDefaultVersion(latest),
      unreadable: stored.unreadable,
      canEdit: can(viewer, 'confirmation.rules_edit'),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(): Promise<Response> {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const editor = await requireRulesEdit();
    const slow = limited(`confirmation-rules-engine-defaults-install:${user.id}`);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);

    const now = new Date();
    const before = await readEngineDocument(db, companyId, storeId);
    if (before.unreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    const context = await readDoorContext({ companyId, storeId, country, seesNames: can(editor, 'users.view'), now });
    const result = await installDefaults(db, { companyId, storeId }, { now, nextWorkStart: nextWorkStart(now, country), byUserId: user.id, context });
    if (!result.installed) {
      if (result.reason === 'UNREADABLE') return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
      if (result.reason === 'HAS_RULES') return NextResponse.json({ installed: false, reason: 'HAS_RULES', errorAr: HAS_RULES_AR });
      return refuse(409, 'RULE_CONFLICTS', CONFLICTS_AR, { conflicts: result.save && !result.save.ok && result.save.reason === 'CONFLICT' ? result.save.conflicts : [] });
    }
    const was = before.doc?.current ?? EMPTY_ENGINE_DOCUMENT;
    await logAudit({
      companyId, userId: user.id, action: 'RULES_ENGINE_CHANGED', entity: 'Store', entityId: storeId,
      previousData: { enabled: was.enabled, rules: was.rules.length, plans: was.plans.length },
      newData: { did: 'DEFAULTS_INSTALLED', version: null, changes: describeChange(before.doc?.current ?? null, result.save.doc.current), when: 'NOW', effectiveAt: result.save.doc.effectiveAt, rules: result.save.doc.current.rules.length, plans: result.save.doc.current.plans.length },
    });
    return NextResponse.json({ installed: true, rules: result.save.doc.current.rules.length, enabled: result.save.doc.current.enabled, isDefault: isDefaultVersion(result.save.doc.current) });
  } catch (error) {
    if (error instanceof EngineUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}
