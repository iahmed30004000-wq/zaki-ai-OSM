import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { catalogItem } from '@/lib/permission-catalog';
import { winbackFlowOn } from '@/lib/winback-flow-gate';
import { requireModeSwitch, requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { winbackRulesRefusal } from '@/lib/confirmation-center/rules-engine/winback-rules-check';
import { conflictsOfStored, readDoorContext } from '@/lib/confirmation-center/rules-engine/door-context';
import { EngineUnreadable, changeStoreEngine, describeChange, engineAt, readEngineDocument, setEngineSwitch, setEditorSwitch, setWinbackPull, setWinbackRelease, setWinbackRules, setWinbackSharedPool } from '@/lib/confirmation-center/rules-engine/storage';
import { validateBacklogRelease, validateWinbackPause, type BacklogRelease, type EngineDocument } from '@/lib/confirmation-center/rules-engine/model';
import { WinbackDeskUnreadable, changeWinbackDesk, readWinbackDesk, type WinbackDeskPatch, type WinbackDeskSettings } from '@/lib/confirmation-center/winback-desk-settings';

/**
 * GET/PUT /api/settings/confirmation-center/rules-engine/switch — THE ENGINE'S ONE SWITCH, FOR THE CURRENT STORE (RE2a1). Same shape and same key as the girls'
 * flow switch beside it (`../../agent-flow`): no new permission.
 *
 *  · GET (`confirmation.rules_view`) → whether the engine is on in this store, and whether the viewer may move it.
 *  · PUT { enabled } (`rules_view` AND `confirmation.mode_switch`) → at once, under the settings row lock, in every version the store keeps (`setEngineSwitch`).
 *    TURNING IT ON is refused (409 `RULE_CONFLICTS`, nothing written) while the stored document — in force or pending — has an ERROR conflict against today's desk.
 *    TURNING IT OFF is one press with no check at all: «إطفاء» must never be refused because some rule is wrong. Saying the value it already has writes nothing.
 *  · PUT { editor } (RE3a, same two permissions) → the NEW EDITOR's screen switch (`editor.enabled`, «المحرر الجديد (تجريبي)»): `/confirmation/rules` draws the new editor shell instead of the old page. Default OFF,
 *    in every version, no conflict check either way (it changes no rule and no pull). TURNING IT OFF is one press with no check. Audit `RULES_EDITOR_SWITCHED`: who, the store, from and to. GET reports `editor`.
 *  · PUT { winbackPull } (RE2b, same two permissions) → the win-back pull's own switch («لما الطابور يفضى طلبات جديدة ينزل طلبات استرجاع»), default OFF, independent of `enabled`, in
 *    every version, no conflict check (it adds no rule). One of the two per press.
 *  · PUT { winbackRules } (RE2c, same two permissions) → the store's new WIN-BACK RULES switch (`winback.rulesOn`), default OFF, independent of the other two, in every version.
 *    TURNING IT ON is refused (409 `WINBACK_RULES_MISSING` / `WINBACK_RULES_CONFLICTS`, nothing written) while the store has no win-back rules saved and in force, or
 *    those rules have a conflict. TURNING IT OFF is one press with no check. One audit row per change (`WINBACK_RULES_SWITCHED`): who, the store, from and to.
 *  · PUT { winbackPool } (RE2d, same two permissions) → the SHARED WIN-BACK POOL switch (`winback.sharedPool`, «ما في قوايم شخصية»), default OFF: the auto-drop's orders wait in the pool the
 *    win-back pull reads instead of going to a private list. TURNING IT ON is refused (409 `WINBACK_POOL_NEEDS_RULES` / `WINBACK_RULES_MISSING` / `WINBACK_RULES_CONFLICTS`, nothing
 *    written) unless the store's win-back rules are in force (the girls' flow ON + `winbackRules` ON + saved rules) — no switch that does nothing. TURNING IT OFF is one press with no
 *    check, and touches no order. Turning `winbackRules` OFF turns this one off with it. Audit `WINBACK_POOL_SWITCHED`. GET says, when it is on and `winbackPull` is off, why the pool only waits.
 *  · PUT { winbackRelease } (RE2e, same two permissions) → the AUTOMATIC BACKLOG RELEASE (`winback.release`, «نزول المتراكم تلقائي»): `{ enabled: true, time: 'HH:mm', max: 1..500 }` to turn it on or change it,
 *    `{ enabled: false }` to turn it off (the stored time and amount are kept). TURNING IT ON is refused (409 `WINBACK_RELEASE_NEEDS_RULES` / `WINBACK_RULES_MISSING` / `WINBACK_RULES_CONFLICTS`,
 *    nothing written) unless the store's win-back rules are in force — no switch that does nothing — and a time or amount that is not valid is 400 in Arabic. TURNING IT OFF is one press with
 *    no check and touches no order; turning `winbackRules` OFF turns it off with it. Audit `WINBACK_RELEASE_CHANGED`: who, before and after (time, amount, on/off) and the sentence of the change.
 *    One audit row per change (`RULES_ENGINE_SWITCHED`): who, the store, from and to. Only `enabled` moves; no rule and no version is added.
 *  · THE WIN-BACK ON THE SAME CARD (the owner, 2–3/12), saved in a key of its own (`winback-desk-settings.ts`) — never in the engine's document. Same two permissions, audit
 *    `RULES_ENGINE_SWITCHED`: PUT { winbackDesk } → the feature's one switch, default ON; OFF is the pull and the card as before it, with no rollback. PUT { winbackPause: { enabled, newWaiting: 1..500 } } or
 *    { enabled: false } → «وقّف الاسترجاع لما الجديد المستني فوق N», default OFF. A bad number is 400 in Arabic.
 */

const PRESSES_PER_WINDOW = 30;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const BAD_BODY_AR = 'الاختيار لازم يكون تشغيل أو إطفاء بس.';
const UNREADABLE_AR = 'قواعد المحرك الجديد المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فالمحرك مطفي وما بنكتب فوقها. راجع المبرمج.';
const DESK_UNREADABLE_AR = 'إعدادات «الاسترجاع بنفس الكرت» المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فالميزة موقّفة وما بنكتب فوقها. راجع المبرمج.';
const CONFLICTS_AR = 'ما انشغّل المحرك: في تعارض بالقواعد المحفوظة. صلّح كل تعارض وجرّب.';
const POOL_NEEDS_RULES_AR = 'ما انشغّل المخزن المشترك: قواعد الاسترجاع الجديدة مش شغّالة لهالمتجر. شغّلها أول (وتأكد إن تدفّق الموظفات الجديد شغّال).';
const RELEASE_NEEDS_RULES_AR = 'ما انشغّل نزول المتراكم: قواعد الاسترجاع الجديدة مش شغّالة لهالمتجر. شغّلها أول (وتأكد إن تدفّق الموظفات الجديد شغّال).';
const POOL_WAITS_AR = 'المخزن المشترك شغّال بس نزول الاسترجاع للموظفات مطفي، فالطلبات بتستنى بالمخزن لحد ما تشغّله.';
const SWITCH_KEY = 'confirmation.mode_switch';
const Body = z.union([z.strictObject({ enabled: z.boolean() }), z.strictObject({ winbackPull: z.boolean() }), z.strictObject({ editor: z.boolean() }), z.strictObject({ winbackRules: z.boolean() }), z.strictObject({ winbackPool: z.boolean() }), z.strictObject({ winbackRelease: z.unknown() }), z.strictObject({ winbackPause: z.unknown() }), z.strictObject({ winbackDesk: z.boolean() })]);

const refuse = (status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) => NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });

function limited(key: string) {
  const limit = rateLimit(key, PRESSES_PER_WINDOW, WINDOW_MS);
  return limit.allowed ? null : NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
}

const releaseAnswer = (r: BacklogRelease | undefined) => ({ enabled: r?.enabled === true, time: r?.time ?? null, max: r?.max ?? null, order: r?.order ?? 'OLDEST' });

const bucketAnswer = (d: WinbackDeskSettings) => ({
  winbackDesk: d.enabled,
  winbackPause: { enabled: d.pause?.enabled === true, newWaiting: d.pause?.newWaiting ?? null },
  winbackDeskUnreadable: d.unreadable,
});

const answer = (storeId: string, desk: WinbackDeskSettings, enabled: boolean, canSwitch: boolean, unreadable: boolean, winbackPull = false, winbackRules = false, winbackPool = false, winbackRelease: BacklogRelease | undefined = undefined, editor = false) => ({
  rulesEngineSwitch: {
    storeId, enabled, editor, winbackPull, winbackRules, winbackPool, winbackRelease: releaseAnswer(winbackRelease), ...bucketAnswer(desk), winbackPoolNoteAr: winbackPool && !winbackPull ? POOL_WAITS_AR : null, canSwitch, unreadable, switchKeyLabel: catalogItem(SWITCH_KEY)?.ar ?? SWITCH_KEY,
  },
});

/** The answer of every verb: built from the STORED current document and the stored desk — the same facts the GET reads — so a PUT answers what the GET that follows will say. */
async function answerFrom(companyId: string, storeId: string, current: EngineDocument | undefined) {
  return NextResponse.json(answer(storeId, await readWinbackDesk(db, companyId, storeId), current?.enabled ?? false, true, false, current?.winback?.pull === true, current?.winback?.rulesOn === true, current?.winback?.sharedPool === true, current?.winback?.release, current?.editor?.enabled === true));
}

const DESK_AUDIT = { enabled: 'winbackDesk', pause: 'winbackPause' } as const;

/** One setting of «the win-back on the same card», saved in its own key under the row lock, with its one audit row. `next` answering null writes nothing; so does saying what is stored. */
async function saveDeskSetting<K extends keyof typeof DESK_AUDIT>(
  ask: { companyId: string; storeId: string; userId: string },
  slot: K,
  next: (stored: WinbackDeskSettings) => WinbackDeskPatch | null
) {
  const { written, before, after } = await changeWinbackDesk(db, ask.companyId, ask.storeId, next);
  if (written) {
    await logAudit({
      companyId: ask.companyId, userId: ask.userId, action: 'RULES_ENGINE_SWITCHED', entity: 'Store', entityId: ask.storeId,
      previousData: { [DESK_AUDIT[slot]]: before[slot] }, newData: { [DESK_AUDIT[slot]]: after[slot] },
    });
  }
  const { doc, unreadable } = await readEngineDocument(db, ask.companyId, ask.storeId);
  const current = unreadable ? undefined : doc?.current;
  return NextResponse.json(answer(ask.storeId, after, current?.enabled ?? false, true, unreadable, current?.winback?.pull === true, current?.winback?.rulesOn === true, current?.winback?.sharedPool === true, current?.winback?.release, current?.editor?.enabled === true));
}

export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    const viewer = await requireRulesView();
    const slow = limited(`confirmation-rules-engine-switch:${user.id}`);
    if (slow) return slow;

    const { doc, unreadable } = await readEngineDocument(db, companyId, storeId);
    const inForce = engineAt(doc, Date.now()).inForce;
    return NextResponse.json(answer(storeId, await readWinbackDesk(db, companyId, storeId), !unreadable && inForce.enabled, can(viewer, SWITCH_KEY), unreadable, !unreadable && inForce.winback?.pull === true, !unreadable && inForce.winback?.rulesOn === true, !unreadable && inForce.winback?.sharedPool === true, unreadable ? undefined : inForce.winback?.release, !unreadable && inForce.editor?.enabled === true));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requireModeSwitch();
    const slow = limited(`confirmation-rules-engine-switch-save:${user.id}`);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', 'اختار متجر من فوق أول.');

    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return refuse(400, 'INVALID_ENGINE_SWITCH', BAD_BODY_AR, { field: 'enabled' });
    const now = new Date();
    if ('editor' in body.data) {
      // The new editor's screen switch (RE3a): same two permissions, no conflict check either way (it changes no rule and no pull), default OFF, in every version. OFF is one press with no check.
      const { editor } = body.data;
      let fromEditor = false;
      const result = await changeStoreEngine(db, companyId, storeId, (stored) => {
        fromEditor = stored?.current.editor?.enabled ?? false;
        return fromEditor === editor ? null : setEditorSwitch(stored, editor, now.getTime(), user.id);
      });
      if (result.written) {
        await logAudit({
          companyId, userId: user.id, action: 'RULES_EDITOR_SWITCHED', entity: 'Store', entityId: storeId,
          previousData: { rulesEditor: fromEditor }, newData: { rulesEditor: editor },
        });
      }
      const current = (await readEngineDocument(db, companyId, storeId)).doc?.current;
      return await answerFrom(companyId, storeId, current);
    }
    if ('winbackPull' in body.data) {
      const { winbackPull } = body.data;
      let fromPull = false;
      const result = await changeStoreEngine(db, companyId, storeId, (stored) => {
        fromPull = stored?.current.winback?.pull ?? false;
        return fromPull === winbackPull ? null : setWinbackPull(stored, winbackPull, now.getTime(), user.id);
      });
      if (result.written) {
        await logAudit({
          companyId, userId: user.id, action: 'RULES_ENGINE_SWITCHED', entity: 'Store', entityId: storeId,
          previousData: { winbackPull: fromPull }, newData: { winbackPull },
        });
      }
      const current = (await readEngineDocument(db, companyId, storeId)).doc?.current;
      return await answerFrom(companyId, storeId, current);
    }
    if ('winbackPool' in body.data) {
      const { winbackPool } = body.data;
      if (winbackPool) {
        // Judged before the lock; only turning ON is judged. Both halves of the gate, then the saved rules themselves.
        if (!(await winbackFlowOn(companyId, storeId))) return refuse(409, 'WINBACK_POOL_NEEDS_RULES', POOL_NEEDS_RULES_AR);
        const refusal = await winbackRulesRefusal(companyId, storeId, now);
        if (refusal) return refuse(409, refusal.code, refusal.errorAr, { conflicts: refusal.conflicts });
      }
      let fromPool = false;
      const result = await changeStoreEngine(db, companyId, storeId, (stored) => {
        fromPool = stored?.current.winback?.sharedPool ?? false;
        return fromPool === winbackPool ? null : setWinbackSharedPool(stored, winbackPool, now.getTime(), user.id);
      });
      if (result.written) {
        await logAudit({
          companyId, userId: user.id, action: 'WINBACK_POOL_SWITCHED', entity: 'Store', entityId: storeId,
          previousData: { winbackPool: fromPool }, newData: { winbackPool },
        });
      }
      const current = (await readEngineDocument(db, companyId, storeId)).doc?.current;
      return await answerFrom(companyId, storeId, current);
    }
    if ('winbackRelease' in body.data) {
      const raw = body.data.winbackRelease;
      const off = typeof raw === 'object' && raw !== null && !Array.isArray(raw) && Object.keys(raw).length === 1 && (raw as { enabled?: unknown }).enabled === false;
      let wanted: BacklogRelease | null = null;
      if (!off) {
        const checked = validateBacklogRelease(raw);
        if (!checked.ok) return refuse(400, 'INVALID_WINBACK_RELEASE', checked.errorAr, { field: checked.field });
        wanted = checked.value;
      }
      if (wanted?.enabled) {
        // Judged before the lock; only turning ON is judged: both halves of the gate, then the saved rules themselves.
        if (!(await winbackFlowOn(companyId, storeId))) return refuse(409, 'WINBACK_RELEASE_NEEDS_RULES', RELEASE_NEEDS_RULES_AR);
        const refusal = await winbackRulesRefusal(companyId, storeId, now);
        if (refusal) return refuse(409, refusal.code, refusal.errorAr, { conflicts: refusal.conflicts });
      }
      let before: BacklogRelease | undefined;
      let beforeDoc: EngineDocument | null = null;
      const result = await changeStoreEngine(db, companyId, storeId, (stored) => {
        before = stored?.current.winback?.release;
        beforeDoc = stored?.current ?? null;
        const next = wanted ?? (before ? { ...before, enabled: false } : null);
        return !next || JSON.stringify(before) === JSON.stringify(next) ? null : setWinbackRelease(stored, next, now.getTime(), user.id);
      });
      const current = result.doc?.current;
      if (result.written && current) {
        await logAudit({
          companyId, userId: user.id, action: 'WINBACK_RELEASE_CHANGED', entity: 'Store', entityId: storeId,
          previousData: { winbackRelease: releaseAnswer(before) }, newData: { winbackRelease: releaseAnswer(current.winback?.release), changes: describeChange(beforeDoc, current) },
        });
      }
      return await answerFrom(companyId, storeId, current);
    }
    if ('winbackDesk' in body.data) {
      const { winbackDesk } = body.data;
      return await saveDeskSetting({ companyId, storeId, userId: user.id }, 'enabled', (stored) => (stored.enabled === winbackDesk ? null : { enabled: winbackDesk }));
    }
    if ('winbackPause' in body.data) {
      const raw = body.data.winbackPause;
      // «إطفاء» is one press with the flag alone; the stored number is kept.
      if (typeof raw === 'object' && raw !== null && Object.keys(raw).length === 1 && (raw as { enabled?: unknown }).enabled === false) {
        return await saveDeskSetting({ companyId, storeId, userId: user.id }, 'pause', (stored) => (stored.pause ? { pause: { ...stored.pause, enabled: false } } : null));
      }
      const checked = validateWinbackPause(raw);
      if (!checked.ok) return refuse(400, 'INVALID_WINBACK_PAUSE', checked.errorAr, { field: checked.field });
      const wanted = checked.value;
      return await saveDeskSetting({ companyId, storeId, userId: user.id }, 'pause', () => ({ pause: wanted }));
    }
    if ('winbackRules' in body.data) {
      const { winbackRules } = body.data;
      // Judged before the lock (reads the offers); only turning ON is judged.
      const refusal = winbackRules ? await winbackRulesRefusal(companyId, storeId, now) : null;
      if (refusal) return refuse(409, refusal.code, refusal.errorAr, { conflicts: refusal.conflicts });
      let fromRules = false;
      const result = await changeStoreEngine(db, companyId, storeId, (stored) => {
        fromRules = stored?.current.winback?.rulesOn ?? false;
        return fromRules === winbackRules ? null : setWinbackRules(stored, winbackRules, now.getTime(), user.id);
      });
      if (result.written) {
        await logAudit({
          companyId, userId: user.id, action: 'WINBACK_RULES_SWITCHED', entity: 'Store', entityId: storeId,
          previousData: { winbackRules: fromRules }, newData: { winbackRules },
        });
      }
      const current = (await readEngineDocument(db, companyId, storeId)).doc?.current;
      return await answerFrom(companyId, storeId, current);
    }
    const { enabled } = body.data;

    // The desk is read before the lock; the document is judged inside it, as it is stored at that moment. Turning OFF reads neither.
    const context = enabled ? await readDoorContext({ companyId, storeId, country, seesNames: false, now }) : null;
    let from = false;
    let refused: ReturnType<typeof conflictsOfStored> | null = null;
    const { written } = await changeStoreEngine(db, companyId, storeId, (stored) => {
      from = stored?.current.enabled ?? false;
      refused = null;
      if (from === enabled) return null;
      if (enabled && context) {
        const judged = conflictsOfStored(stored, context, now);
        if ([...judged.inForce, ...judged.pending].some((c) => c.severity === 'ERROR')) {
          refused = judged;
          return null;
        }
      }
      return setEngineSwitch(stored, enabled, now.getTime(), user.id);
    });
    const judged = refused as ReturnType<typeof conflictsOfStored> | null;
    if (judged) return refuse(409, 'RULE_CONFLICTS', CONFLICTS_AR, { conflicts: [...judged.inForce, ...judged.pending].filter((c) => c.severity === 'ERROR') });
    if (written) {
      await logAudit({
        companyId, userId: user.id, action: 'RULES_ENGINE_SWITCHED', entity: 'Store', entityId: storeId,
        previousData: { rulesEngine: from }, newData: { rulesEngine: enabled },
      });
    }
    return await answerFrom(companyId, storeId, (await readEngineDocument(db, companyId, storeId)).doc?.current);
  } catch (error) {
    if (error instanceof EngineUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    if (error instanceof WinbackDeskUnreadable) return refuse(409, 'WINBACK_DESK_UNREADABLE', DESK_UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}
