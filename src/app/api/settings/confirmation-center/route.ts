import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can, hasFullAccess } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { nextWorkStart } from '@/lib/confirmation-rule-settings';
import { versionedAfterCancel, versionedAfterSave } from '@/lib/versioned-settings';
import { findConflicts, type CenterAgent, type CenterConflict, type OfferPrice, type RoutingWindow } from '@/lib/confirmation-center/conflicts';
import { readDeskAgents, readDeskBase, readOfferPrices, type DeskCountry } from '@/lib/confirmation-center/desk-context';
import { readCenterScreen, readGrantNotices } from '@/lib/confirmation-center/center-screen';
import { readDeskDay, readRoutingWindows, todayTable } from '@/lib/confirmation-center/rules-view';
import { readSeats, seatAgents, validateSeats, writeSeats, type TurnSeat } from '@/lib/confirmation-center/turn-seats';
import { CENTER_RANGES, CENTER_SETTINGS_TODAY, agentFlowOf, validateCenterSettings, withAgentFlow, type CenterSettings } from '@/lib/confirmation-center/settings-model';
import { requireRulesEdit, requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { CenterUnreadable, centerAt, changeStoreCenter, changeStoreCenterIn, readStoreCenter, type CenterDocument } from '@/lib/confirmation-center/store-settings';

/**
 * GET/PUT/POST /api/settings/confirmation-center — the confirmation centre's settings OF THE CURRENT STORE («بهالمتجر»), stage 1 of the rebuild. INERT: no pull,
 * job or screen reads them yet, and a store nobody saved anything for is today. Seen with `confirmation.rules_view`; changed with it and
 * `confirmation.rules_edit`; a change that moves the distribution mode (or the manual sub-mode) needs `confirmation.mode_switch` as well (the owner, 30/11:
 * these doors asked `settings.view` / `settings.manage` before, and the migration gave the new boxes to exactly those holders).
 * The girls' flow (`agentFlow`) is NOT moved here: a save and «رجّع» keep the store's own value (`…/confirmation-center/agent-flow` moves it).
 *
 *  · GET  → the settings in force, the pending change, the versions, what contradicts the rules NOW (the desk may have changed since the save), the desk in turn
 *           order, and when «بداية الدوام الجاي» is.
 *  · PUT  { settings, when: 'NOW' | 'NEXT_WORK_START' } → the shape (400), then the contradictions (409 `RULE_CONFLICTS`, every one with its scope; nothing
 *           stored). The moment is the SERVER's. A pending change is judged here, before it can ever start.
 *  · POST { action: 'revert', version?, when? } → cancel the pending change, or bring a version back — judged again against today's desk and offers.
 * One audit row per change: who, when, the store, the mode from and to, and the whole value before and after.
 *
 * THE RULES CENTRE (stage 5) adds:
 *  · GET also answers what the page shows beside the rules (`center-screen.ts`): the seats, the girls' cards, the «today» table, today's schedule as a plan,
 *    grants that contradict each other, and since when the mode in force.
 *  · PUT takes the turns too (`seats`): judged together with the settings and written with them, or neither — with `NEXT_WORK_START` the seats act at once, so the
 *    rules in force until then are judged against them as well.
 *  · POST { action: 'check', settings, seats?, when? } → the same validator on a draft, writing nothing: the sticky bar only mirrors it.
 *  Every judgement reads the special routing rules that name the store's new orders; if they cannot be read, nothing is saved.
 *
 * Names are answered only with `users.view` (as «مين مربوطة» does); without it a person is her turn's number.
 */

type Body = Record<string, unknown> | null;
const WHEN = ['NOW', 'NEXT_WORK_START'] as const;
type When = (typeof WHEN)[number];

const READS_PER_WINDOW = 30;
/** The check runs while the owner types (a moment after he stops). */
const CHECKS_PER_WINDOW = 120;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const WHEN_AR = 'وقت السريان لازم يكون «هلق» أو «من بداية الدوام الجاي».';
const CONFLICTS_AR = 'في تعارض بالقواعد، فما انحفظ إشي. صلّح كل تعارض وجرّب.';
const UNREADABLE_AR = 'إعدادات هالمتجر المحفوظة مش مفهومة لهالنسخة من النظام، فما بنكتب فوقها. راجع المبرمج.';
const MODE_KEY = 'confirmation.mode_switch';
const MODE_FORBIDDEN_AR = 'تبديل وضع التوزيع بدو صلاحية «تبديل وضع التوزيع» من «الصلاحيات». ما انحفظ إشي.';
const AI_FORBIDDEN_AR = 'تحويل المتجر للوضع الذكي بدو صلاحية كاملة (المالك أو الأدمن). ما انحفظ إشي.';
const NOT_ACTING_AR = 'هالإعدادات بتنحفظ وبتنفحص، بس السحب لسا ما بيقراها. بتشتغل بالمرحلة الجاية.';
const UNTIL_THEN_AR = 'بالقواعد السارية لحد وقتها (المقاعد بتسري هلق): ';
const NOT_ON_DESK_AR = 'في مقعد فيه حدا مش من مكتب هالمتجر (ما معه صلاحية السحب هون).';

function refuse(status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });
}

function limited(key: string, perWindow = READS_PER_WINDOW) {
  const limit = rateLimit(key, perWindow, WINDOW_MS);
  return limit.allowed ? null : NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
}

function whenOf(raw: unknown, fallback: When): When | null {
  if (raw === undefined) return fallback;
  return (WHEN as readonly unknown[]).includes(raw) ? (raw as When) : null;
}

/** Does writing `next` move how orders are handed out — against what is in force, or against the change waiting for its moment? */
function movesTheMode(next: CenterSettings, was: ReturnType<typeof centerAt>): boolean {
  const differs = (a: CenterSettings) => a.mode !== next.mode || a.manualSubMode !== next.manualSubMode;
  return differs(was.rule) || (was.pending !== null && differs(was.pending.rule));
}

/** Does writing `next` move the store INTO the smart mode — it is in force as something else? That one move is for full access only. */
const entersAi = (next: CenterSettings, was: ReturnType<typeof centerAt>) => next.mode === 'AI' && was.rule.mode !== 'AI';

const offerIdsOf = (settings: readonly CenterSettings[]) => settings.flatMap((s) => s.winback?.discounts.map((d) => d.offerId) ?? []);

/** The desk as the viewer may read it: names with `users.view`, else the turn's number — in the conflicts' sentences too. */
const asSeenBy = (agents: CenterAgent[], seesNames: boolean): CenterAgent[] =>
  seesNames ? agents : agents.map((a, i) => ({ ...a, name: `الموظفة رقم ${i + 1} بالدور` }));

const timeOfStore = (country: DeskCountry) => country.timezone;

/** The special routing rules of the store's new orders — or none when they cannot be read for SHOWING. A save reads them itself and fails if it cannot. */
async function routingToShow(companyId: string, storeId: string, timezone: string, now: number): Promise<RoutingWindow[]> {
  try {
    return await readRoutingWindows({ companyId, storeId, now: new Date(now), timezone });
  } catch (error) {
    console.warn('[settings/confirmation-center] routing rules unreadable:', error instanceof Error ? error.name : 'unknown');
    return [];
  }
}

async function answer(args: {
  companyId: string;
  storeId: string;
  country: DeskCountry;
  doc: CenterDocument | null;
  unreadable: boolean;
  agents: CenterAgent[];
  seesNames: boolean;
  offers?: OfferPrice[];
  nowMs: number;
  nextStart: Date;
}) {
  const { rule: inForce, pending } = centerAt(args.doc, args.nowMs);
  const offers = args.offers ?? (await readOfferPrices(args.companyId, offerIdsOf([inForce, ...(pending ? [pending.rule] : [])])));
  const routing = await routingToShow(args.companyId, args.storeId, timeOfStore(args.country), args.nowMs);
  const judge = (settings: CenterSettings): CenterConflict[] => findConflicts(settings, { agents: args.agents, offers, routing });
  const previous = (args.doc?.previous ?? []).map((p, version) => ({ version, settings: p.rule, replacedAt: p.replacedAt, byUserId: p.byUserId }));
  const seats = await readSeats(db, args.companyId, args.storeId);
  const screen = await readCenterScreen({
    companyId: args.companyId,
    storeId: args.storeId,
    country: args.country,
    agents: args.agents,
    seats,
    inForce,
    authorIds: [args.doc?.byUserId ?? null, pending?.byUserId ?? null, ...previous.map((p) => p.byUserId)],
    seesNames: args.seesNames,
    nowMs: args.nowMs,
  });
  return {
    confirmationCenter: {
      storeId: args.storeId,
      settings: inForce,
      conflicts: judge(inForce),
      pending: pending ? { settings: pending.rule, effectiveAt: pending.effectiveAt, byUserId: pending.byUserId, conflicts: judge(pending.rule) } : null,
      previous,
      savedAt: args.doc?.savedAt ?? null,
      byUserId: args.doc?.byUserId ?? null,
      unreadable: args.unreadable,
      today: CENTER_SETTINGS_TODAY,
      ranges: CENTER_RANGES,
      agents: args.agents.map((a) => ({ id: a.id, name: a.name, workFrom: a.workFrom, workTo: a.workTo })),
      nextWorkStart: args.nextStart.toISOString(),
      actingYet: false,
      notActingYetAr: NOT_ACTING_AR,
      ...screen,
    },
  };
}

/** The turns a body sends, checked against this store's desk — or the refusal. Null = the body sends none. */
type SeatsOfBody = null | { refused: Response } | { refused?: undefined; seats: TurnSeat[]; agents: CenterAgent[] };
async function seatsOfBody(body: Body, ask: { companyId: string; storeId: string; country: DeskCountry; seesNames: boolean }): Promise<SeatsOfBody> {
  if (!body || body.seats === undefined) return null;
  const checked = validateSeats(body.seats);
  if (!checked.ok) return { refused: refuse(400, 'INVALID_SEATS', checked.errorAr, { field: checked.field }) };
  const base = await readDeskBase(ask.companyId, ask.storeId, ask.country);
  const onDesk = new Set(base.map((a) => a.id));
  if (checked.seats.some((x) => x.userId !== null && !onDesk.has(x.userId))) return { refused: refuse(400, 'NOT_ON_DESK', NOT_ON_DESK_AR, { field: 'seats' }) };
  return { seats: checked.seats, agents: asSeenBy(seatAgents(base, checked.seats), ask.seesNames) };
}

/**
 * THE JUDGEMENT OF A SAVE: the settings to be stored with the desk as it will sit — and, when new seats act before the new
 * settings do, the settings in force until then with those seats.
 */
function judgeDraft(ask: { next: CenterSettings; untilThen: CenterSettings | null; agents: CenterAgent[]; offers: OfferPrice[]; routing: RoutingWindow[] }): CenterConflict[] {
  const judge = (x: CenterSettings) => findConflicts(x, { agents: ask.agents, offers: ask.offers, routing: ask.routing });
  const now = judge(ask.next);
  if (!ask.untilThen) return now;
  const said = new Set(now.map((c) => `${c.code}|${c.messageAr}`));
  return [...now, ...judge(ask.untilThen).filter((c) => !said.has(`${c.code}|${c.messageAr}`)).map((c) => ({ ...c, messageAr: `${UNTIL_THEN_AR}${c.messageAr}` }))];
}

/**
 * «Edit / switch without view» is a conflict of the rules like any other: while somebody holds it, a save is refused. A failed
 * read of the grants stops nothing (the screen reads them the same way) — the rules themselves never wait on it.
 */
async function grantConflicts(companyId: string, storeId: string, seesNames: boolean): Promise<CenterConflict[]> {
  try {
    return await readGrantNotices(companyId, storeId, seesNames);
  } catch {
    return [];
  }
}

export async function GET(): Promise<Response> {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const viewer = await requireRulesView();
    const slow = limited(`confirmation-center:${user.id}`);
    if (slow) return slow;

    const now = Date.now();
    const stored = await readStoreCenter(db, companyId, storeId);
    const seesNames = can(viewer, 'users.view');
    const agents = asSeenBy(await readDeskAgents(companyId, storeId, country), seesNames);
    return NextResponse.json({
      ...(await answer({ companyId, storeId, country, doc: stored.doc, unreadable: stored.unreadable, agents, seesNames, nowMs: now, nextStart: nextWorkStart(new Date(now), country) })),
      canEdit: can(viewer, 'confirmation.rules_edit'),
      canSwitchMode: can(viewer, MODE_KEY),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request): Promise<Response> {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const editor = await requireRulesEdit();
    const slow = limited(`confirmation-center-save:${user.id}`);
    if (slow) return slow;

    const body = (await req.json().catch(() => null)) as Body;
    const checked = validateCenterSettings(body && typeof body === 'object' ? body.settings : undefined);
    if (!checked.ok) return refuse(400, 'INVALID_CENTER_SETTINGS', checked.errorAr, { field: checked.field });
    const when = whenOf(body?.when, 'NEXT_WORK_START');
    if (!when) return refuse(400, 'INVALID_WHEN', WHEN_AR, { field: 'when' });

    const seesNames = can(editor, 'users.view');
    const sent = await seatsOfBody(body, { companyId, storeId, country, seesNames });
    if (sent?.refused) return sent.refused;
    const agents = sent ? sent.agents : asSeenBy(await readDeskAgents(companyId, storeId, country), seesNames);
    const now = Date.now();
    const effectiveAt = when === 'NOW' ? new Date(now) : nextWorkStart(new Date(now), country);
    // With new seats that act before the new settings, the settings in force until then are judged too (read here, and again under the lock).
    const untilThen = sent && when !== 'NOW' ? centerAt((await readStoreCenter(db, companyId, storeId)).doc, now).rule : null;
    const offers = await readOfferPrices(companyId, offerIdsOf([checked.settings, ...(untilThen ? [untilThen] : [])]));
    const routing = await readRoutingWindows({ companyId, storeId, now: new Date(now), timezone: timeOfStore(country) });
    const conflicts = [...judgeDraft({ next: checked.settings, untilThen, agents, offers, routing }), ...(await grantConflicts(companyId, storeId, seesNames))];
    if (conflicts.length > 0) return refuse(409, 'RULE_CONFLICTS', CONFLICTS_AR, { conflicts });

    let before: ReturnType<typeof centerAt> | null = null;
    let saved: CenterSettings = checked.settings;
    let modeRefused = false;
    let aiRefused = false;
    const next = (stored: CenterDocument | null) => {
      before = centerAt(stored, now);
      // The store's flow stays whatever it is: what the body says about it is not read.
      saved = withAgentFlow(checked.settings, agentFlowOf(before.rule));
      aiRefused = entersAi(saved, before) && !hasFullAccess(editor);
      if (aiRefused) return null;
      modeRefused = movesTheMode(saved, before) && !can(editor, MODE_KEY);
      if (modeRefused) return null;
      return versionedAfterSave(stored, { rule: saved, effectiveAt, byUserId: user.id }, now, CENTER_SETTINGS_TODAY);
    };
    let seatsBefore: TurnSeat[] | null = null;
    const { doc } = sent
      ? await db.$transaction(async (tx) => {
          const out = await changeStoreCenterIn(tx, companyId, storeId, next);
          if (!out.written) return out;
          const was = await readSeats(tx, companyId, storeId);
          if (JSON.stringify(was) !== JSON.stringify(sent.seats)) {
            await writeSeats(tx, { companyId, storeId, byUserId: user.id, seats: sent.seats, now: new Date(now) });
            seatsBefore = was;
          }
          return out;
        })
      : await changeStoreCenter(companyId, storeId, next);
    if (aiRefused) return refuse(403, 'AI_MODE_NEEDS_FULL_ACCESS', AI_FORBIDDEN_AR, { field: 'mode' });
    if (modeRefused) return refuse(403, 'MODE_SWITCH_FORBIDDEN', MODE_FORBIDDEN_AR, { field: 'mode' });
    if (sent && seatsBefore) {
      await logAudit({ companyId, userId: user.id, action: 'CONFIRMATION_SEATS_CHANGED', entity: 'Store', entityId: storeId, previousData: { seats: seatsBefore }, newData: { seats: sent.seats } });
    }

    const was = before as ReturnType<typeof centerAt> | null;
    await logAudit({
      companyId, userId: user.id, action: 'CONFIRMATION_CENTER_CHANGED', entity: 'Store', entityId: storeId,
      previousData: was, newData: { settings: saved, modeFrom: was?.rule.mode ?? null, modeTo: saved.mode, when, effectiveAt: effectiveAt.toISOString() },
    });
    return NextResponse.json(await answer({ companyId, storeId, country, doc, unreadable: false, agents, seesNames, nowMs: now, nextStart: nextWorkStart(new Date(now), country) }));
  } catch (error) {
    if (error instanceof CenterUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}

/** POST { action: 'check' } — what a save of this draft would be told, and the «today» table it would make. Writes nothing. */
async function checkDraft(body: Record<string, unknown>, ask: { companyId: string; storeId: string; country: DeskCountry; seesNames: boolean }) {
  const checked = validateCenterSettings(body.settings);
  if (!checked.ok) return refuse(400, 'INVALID_CENTER_SETTINGS', checked.errorAr, { field: checked.field });
  const when = whenOf(body.when, 'NEXT_WORK_START');
  if (!when) return refuse(400, 'INVALID_WHEN', WHEN_AR, { field: 'when' });
  const sent = await seatsOfBody(body, ask);
  if (sent?.refused) return sent.refused;
  const agents = sent ? sent.agents : asSeenBy(await readDeskAgents(ask.companyId, ask.storeId, ask.country), ask.seesNames);
  const now = Date.now();
  const untilThen = sent && when !== 'NOW' ? centerAt((await readStoreCenter(db, ask.companyId, ask.storeId)).doc, now).rule : null;
  const offers = await readOfferPrices(ask.companyId, offerIdsOf([checked.settings, ...(untilThen ? [untilThen] : [])]));
  const routing = await readRoutingWindows({ companyId: ask.companyId, storeId: ask.storeId, now: new Date(now), timezone: timeOfStore(ask.country) });
  const { checkedIn } = await readDeskDay({ companyId: ask.companyId, storeId: ask.storeId, userIds: agents.map((a) => a.id), country: ask.country, now: new Date(now) });
  return NextResponse.json({
    conflicts: [...judgeDraft({ next: checked.settings, untilThen, agents, offers, routing }), ...(await grantConflicts(ask.companyId, ask.storeId, ask.seesNames))],
    todayTable: todayTable(checked.settings, agents, checkedIn),
  });
}

export async function POST(req: Request): Promise<Response> {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const editor = await requireRulesEdit();
    const body = (await req.json().catch(() => null)) as Body;
    if (body?.action === 'check') {
      const often = limited(`confirmation-center-check:${user.id}`, CHECKS_PER_WINDOW);
      if (often) return often;
      return await checkDraft(body, { companyId, storeId, country, seesNames: can(editor, 'users.view') });
    }
    const slow = limited(`confirmation-center-save:${user.id}`);
    if (slow) return slow;

    if (!body || body.action !== 'revert') return refuse(400, 'UNKNOWN_ACTION', 'الطلب لازم يكون «رجّع» أو «افحص» بس.');
    const version = body.version;
    if (version !== undefined && !(typeof version === 'number' && Number.isInteger(version) && version >= 0)) {
      return refuse(400, 'INVALID_VERSION', 'رقم النسخة لازم يكون رقم صحيح من القائمة.', { field: 'version' });
    }
    const when = whenOf(body.when, 'NOW');
    if (!when) return refuse(400, 'INVALID_WHEN', WHEN_AR, { field: 'when' });

    const agents = asSeenBy(await readDeskAgents(companyId, storeId, country), can(editor, 'users.view'));
    // Every offer any version names, read before the lock: the version brought back is judged inside it, on the value as stored at that moment.
    const seen = await readStoreCenter(db, companyId, storeId);
    const offers = await readOfferPrices(companyId, offerIdsOf(seen.doc ? [seen.doc.current, ...seen.doc.previous.map((p) => p.rule)] : []));
    const routing = await readRoutingWindows({ companyId, storeId, now: new Date(), timezone: timeOfStore(country) });

    const now = Date.now();
    const effectiveAt = when === 'NOW' ? new Date(now) : nextWorkStart(new Date(now), country);
    let before: ReturnType<typeof centerAt> | null = null;
    let did: 'CANCELLED' | 'REVERTED' | null = null;
    let conflicts: CenterConflict[] = [];
    let modeRefused = false;
    let aiRefused = false;
    const { written, doc } = await changeStoreCenter(companyId, storeId, (stored) => {
      before = centerAt(stored, now);
      did = null;
      conflicts = [];
      modeRefused = false;
      aiRefused = false;
      if (version === undefined && before.pending) {
        const cancelled = versionedAfterCancel(stored, now, CENTER_SETTINGS_TODAY);
        modeRefused = cancelled !== null && movesTheMode(cancelled.current, before) && !can(editor, MODE_KEY);
        if (modeRefused) return null;
        did = 'CANCELLED';
        return cancelled;
      }
      const target = stored?.previous[version ?? 0];
      if (!target) return null;
      // «رجّع» brings the rules back, never the girls' flow.
      const back = withAgentFlow(target.rule, agentFlowOf(before.rule));
      aiRefused = entersAi(back, before) && !hasFullAccess(editor);
      if (aiRefused) return null;
      modeRefused = movesTheMode(back, before) && !can(editor, MODE_KEY);
      if (modeRefused) return null;
      conflicts = findConflicts(back, { agents, offers, routing });
      if (conflicts.length > 0) return null;
      did = 'REVERTED';
      return versionedAfterSave(stored, { rule: back, effectiveAt, byUserId: user.id }, now, CENTER_SETTINGS_TODAY);
    });
    if (aiRefused) return refuse(403, 'AI_MODE_NEEDS_FULL_ACCESS', AI_FORBIDDEN_AR, { field: 'mode' });
    if (modeRefused) return refuse(403, 'MODE_SWITCH_FORBIDDEN', MODE_FORBIDDEN_AR, { field: 'mode' });
    if (conflicts.length > 0) return refuse(409, 'RULE_CONFLICTS', CONFLICTS_AR, { conflicts });
    if (!written) return refuse(409, 'NO_SUCH_VERSION', 'ما في نسخة قبل هاي ترجعلها.');

    const was = before as ReturnType<typeof centerAt> | null;
    const after = centerAt(doc, now);
    await logAudit({
      companyId, userId: user.id, action: 'CONFIRMATION_CENTER_REVERTED', entity: 'Store', entityId: storeId,
      previousData: was, newData: { did, version: version ?? 0, modeFrom: was?.rule.mode ?? null, modeTo: doc?.current.mode ?? null, ...after, effectiveAt: doc?.effectiveAt ?? null },
    });
    return NextResponse.json(await answer({ companyId, storeId, country, doc, unreadable: false, agents, seesNames: can(editor, 'users.view'), offers, nowMs: now, nextStart: nextWorkStart(new Date(now), country) }));
  } catch (error) {
    if (error instanceof CenterUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}
