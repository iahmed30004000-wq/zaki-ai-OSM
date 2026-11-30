import { NEVER_WINBACK_REASONS, SELECTABLE_WINBACK_REASONS, winbackLabel } from '../winback';
import { hhmmToMinutes } from '../work-hours';
import type { AttemptWho, CenterSettings, ForcedRotation, NoAnswerPlan, OfferDiscount } from './settings-model';
import { ATTEMPT_WHO_AR, CENTER_SETTINGS_TODAY } from './settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «في تعارض» — WHETHER A STORE'S RULES CONTRADICT EACH OTHER (the centre's rebuild, stage 1; the prompt's section 2.6). Pure: no database, no clock.
 *
 * The door runs it on every save, the pending one included, and on a version before it is brought back; a value with one conflict is not stored. Every conflict
 * carries its scope — «عامة», «خاصة: فلانة», «بين قواعد فلانة نفسها», «بين فلانة وفلانة» — and the section of the rules it lives in.
 *
 * `agents` is the store's DESK in turn order: who can pull here. Who actually checked in on a given day is not known at save time; keeping one of them on «الجديد»
 * then is the pull's own job (stage 2), not something a save can prove. The same holds for a «who»: it is judged against the whole desk, so a shift with fewer
 * people than the desk can still bring a turn back to the same one — what the pull does then is also stage 2's.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface CenterAgent {
  id: string;
  name: string;
  /** Her working day in minutes of the store's day (her own shift, else the country's). */
  workFrom: number;
  workTo: number;
  takesWinback: boolean;
  /** A special start of her slot, in minutes; null = the rotation's. */
  noAnswerHour: number | null;
  winbackHour: number | null;
}

/** An offer as the server read it from the product: the only source of a price. */
export interface OfferPrice {
  offerId: string;
  productId: string;
  productName: string;
  offerName: string;
  /** Pieces the customer gets: paid and free. */
  units: number;
  price: number;
}

export type ConflictScope =
  | { kind: 'GENERAL' }
  | { kind: 'AGENT'; agentId: string }
  | { kind: 'AGENT_SELF'; agentId: string }
  | { kind: 'AGENTS'; agentIds: string[] };

export type ConflictSection = 'mode' | 'team' | 'plan' | 'forced' | 'winback' | 'permissions';

export type ConflictCode =
  | 'MODE_AI_NOT_BUILT'
  | 'NO_AGENT_ON_DUTY'
  | 'ALL_AGENTS_FORCED'
  | 'OWN_SLOTS_OVERLAP'
  | 'SLOT_OUTSIDE_WORK_HOURS'
  | 'WINBACK_HOURS_WITHOUT_TAKER'
  | 'PLAN_DAY_BACKWARDS'
  | 'PLAN_TWO_HANDLER_HOURS_SAME_DAY'
  | 'PLAN_AFTER_SHORTER_THAN_GAP'
  | 'PLAN_FIXED_TOO_CLOSE'
  | 'PLAN_WHO_IS_SAME_AGENT'
  | 'PLAN_HANDLER_HOUR_WITHOUT_HOURS'
  | 'WINBACK_NO_REASON'
  | 'WINBACK_FORBIDDEN_REASON'
  | 'WINBACK_UNKNOWN_REASON'
  | 'WINBACK_OFFER_UNKNOWN'
  | 'WINBACK_PRICE_NOT_POSITIVE'
  | 'WINBACK_BIGGER_OFFER_NOT_DEARER'
  | 'ROUTING_LEAVES_NEW_UNCOVERED'
  | 'RULES_EDIT_WITHOUT_VIEW'
  | 'MODE_SWITCH_WITHOUT_VIEW';

export interface CenterConflict {
  code: ConflictCode;
  section: ConflictSection;
  scope: ConflictScope;
  scopeAr: string;
  messageAr: string;
}

/**
 * WHAT THE CENTRE NEVER LETS DROP INTO WINBACK: the four nobody may ring, and «خارج التغطية» (the owner's decision 7, 27/11). It binds what is saved HERE; the
 * company's winback rule, which today may tick «خارج التغطية», is not touched by this file.
 */
export const CENTER_NEVER_WINBACK: readonly string[] = [...NEVER_WINBACK_REASONS, 'OUT_OF_SERVICE_AREA'];

/** `ANY` has no turn: whoever pulls it. */
const TURNS_AWAY: Record<AttemptWho, number | null> = { SAME: 0, NEXT: 1, SECOND_NEXT: 2, ANY: null };

export type RotationKey = 'noAnswer' | 'winback';
const ROTATION_AR: Record<RotationKey, string> = { noAnswer: 'ساعة «لا رد»', winback: 'ساعة الاسترجاع' };

export interface ForcedSlot {
  agentId: string;
  from: number;
  to: number;
  /** From her own special hour, not from the rotation. */
  special: boolean;
}

/**
 * THE SLOTS OF ONE ROTATION: slot i belongs to the people `[i*k, i*k+k)` in turn order. Somebody with a special hour starts at it and is not counted in the
 * rotation. The winback rotation is of those who take winback. A rotation that is off has no slot, for anybody.
 */
export function forcedSlots(rotation: ForcedRotation | null, agents: readonly CenterAgent[], key: RotationKey): ForcedSlot[] {
  if (!rotation) return [];
  const start = hhmmToMinutes(rotation.start)!;
  let turn = 0;
  return agents
    .filter((a) => key !== 'winback' || a.takesWinback)
    .map((a) => {
      const own = key === 'winback' ? a.winbackHour : a.noAnswerHour;
      if (own !== null) return { agentId: a.id, from: own, to: own + rotation.slotMinutes, special: true };
      const group = Math.floor(turn++ / rotation.agentsAtOnce);
      return { agentId: a.id, from: start + group * rotation.slotMinutes, to: start + (group + 1) * rotation.slotMinutes, special: false };
    });
}

const clockAr = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
const spanAr = (from: number, to: number) => `${clockAr(from)} لـ${clockAr(to)}`;
const andAr = (names: string[]) => names.join(' و');
const cents = (n: number) => Math.round(n * 100) / 100;

/** What an offer would be offered at: from the server's price and the stored discount only. For the check below; no order is priced by it (stage 6 does that). */
export function discountedOfferPrice(price: number, discount: Pick<OfferDiscount, 'kind' | 'value'>): number {
  return cents(discount.kind === 'PERCENT' ? price * (1 - discount.value / 100) : price - discount.value);
}

/**
 * ONE HOUR WINDOW OF A SPECIAL ROUTING RULE THAT NAMES NEW ORDERS («هالطلبات بس لهالموظفات», of a store, a product or a
 * channel). While it runs, those new orders have only its people — so they must not all be forced away from «الجديد».
 */
export interface RoutingWindow {
  ruleName: string;
  /** The rule's scope in words — «بمتجر…»، «لمنتج…»، «من مصدر…»; empty = every new order. */
  scopeWordsAr: string;
  /** Minutes of the store's day; a window through midnight comes as two. */
  from: number;
  to: number;
  /** Who takes those orders; null = everyone but `excluded`. */
  people: readonly string[] | null;
  excluded: readonly string[];
}

export interface ConflictContext {
  /** The store's desk, in turn order. */
  agents: readonly CenterAgent[];
  /** Every offer a discount names, read by the server. */
  offers: readonly OfferPrice[];
  /** The special routing rules that name this store's new orders. */
  routing?: readonly RoutingWindow[];
}

/** Whom a grant is checked of, for the permission contradictions. */
export interface GrantHolder {
  id: string;
  name: string;
  view: boolean;
  edit: boolean;
  modeSwitch: boolean;
}

/**
 * «تعديل بلا شوفة» (and «تبديل بلا شوفة»), of each person who holds such a pair — the prompt's 2.6 «Permissions». Such a
 * person can neither edit nor switch: the doors ask «view» too, and the permissions screen refuses to save a new pair like it.
 * This says the ones that exist, beside the rules, each with its scope.
 */
export function findPermissionConflicts(holders: readonly GrantHolder[]): CenterConflict[] {
  return holders.flatMap((p) => {
    if (p.view) return [];
    const one = (code: ConflictCode, messageAr: string): CenterConflict => ({ code, section: 'permissions', scope: { kind: 'AGENT', agentId: p.id }, scopeAr: `خاصة: ${p.name}`, messageAr });
    return [
      ...(p.edit ? [one('RULES_EDIT_WITHOUT_VIEW', `${p.name} معها «تعديل قواعد التأكيد» بلا «عرضها»، فما بتقدر تعدّل. أعطيها «عرض قواعد مركز التأكيد» أو شيل «التعديل» من «الصلاحيات».`)] : []),
      ...(p.modeSwitch ? [one('MODE_SWITCH_WITHOUT_VIEW', `${p.name} معها «تبديل وضع التوزيع» بلا «عرض القواعد»، فما بتقدر تبدّل. أعطيها «العرض» أو شيل «التبديل» من «الصلاحيات».`)] : []),
    ];
  });
}

/** The conflicts of ONE plan beside the forced hours it will run with — for a plan builder to show as the owner types. The save judges the same way. */
export function findPlanConflicts(plan: NoAnswerPlan, ctx: ConflictContext & { forcedNoAnswer: ForcedRotation | null }): CenterConflict[] {
  const settings: CenterSettings = { ...structuredClone(CENTER_SETTINGS_TODAY), noAnswerPlan: plan, forced: { noAnswer: ctx.forcedNoAnswer, winback: null } };
  return findConflicts(settings, ctx).filter((c) => c.section === 'plan');
}

export function findConflicts(settings: CenterSettings, ctx: ConflictContext): CenterConflict[] {
  const out: CenterConflict[] = [];
  const agents = ctx.agents;
  const count = agents.length;
  const nameOf = new Map(agents.map((a) => [a.id, a.name]));
  const add = (code: ConflictCode, section: ConflictSection, scope: ConflictScope, messageAr: string) => {
    const scopeAr =
      scope.kind === 'GENERAL' ? 'عامة'
      : scope.kind === 'AGENT' ? `خاصة: ${nameOf.get(scope.agentId) ?? ''}`
      : scope.kind === 'AGENT_SELF' ? `بين قواعد ${nameOf.get(scope.agentId) ?? ''} نفسها`
      : `بين ${andAr(scope.agentIds.map((id) => nameOf.get(id) ?? ''))}`;
    out.push({ code, section, scope, scopeAr, messageAr });
  };
  const general: ConflictScope = { kind: 'GENERAL' };

  if (settings.mode === 'AI') add('MODE_AI_NOT_BUILT', 'mode', general, 'الوضع الذكي لسا ما انبنى، وبدو موافقة لحاله. خلّي الوضع «بالقواعد» أو «يدوي».');
  if (count === 0) add('NO_AGENT_ON_DUTY', 'team', general, 'ما في ولا موظفة بتسحب بهالمتجر. أعطي وحدة ع الأقل صلاحية السحب من «الصلاحيات».');

  /* ── forced hours ── */
  const slots: Record<RotationKey, ForcedSlot[]> = {
    noAnswer: forcedSlots(settings.forced.noAnswer, agents, 'noAnswer'),
    winback: forcedSlots(settings.forced.winback, agents, 'winback'),
  };
  if (settings.forced.winback && count > 0 && slots.winback.length === 0) {
    add('WINBACK_HOURS_WITHOUT_TAKER', 'forced', general, 'ساعات الاسترجاع الإجبارية شغّالة، وما في ولا موظفة بتاخد استرجاع.');
  }
  for (const agent of agents) {
    for (const key of ['noAnswer', 'winback'] as const) {
      const slot = slots[key].find((s) => s.agentId === agent.id);
      if (!slot || (slot.from >= agent.workFrom && slot.to <= agent.workTo)) continue;
      add(
        'SLOT_OUTSIDE_WORK_HOURS',
        'forced',
        slot.special ? { kind: 'AGENT', agentId: agent.id } : general,
        `${ROTATION_AR[key]} تبعت ${agent.name} (${spanAr(slot.from, slot.to)}) برّا ساعات دوامها (${spanAr(agent.workFrom, agent.workTo)}).${slot.special ? '' : ' بكّر البداية، أو قصّر الدور، أو زيد عدد الموظفات مع بعض.'}`
      );
    }
    const a = slots.noAnswer.find((s) => s.agentId === agent.id);
    const b = slots.winback.find((s) => s.agentId === agent.id);
    if (a && b && a.from < b.to && b.from < a.to) {
      add('OWN_SLOTS_OVERLAP', 'forced', { kind: 'AGENT_SELF', agentId: agent.id }, `${agent.name} مجبورة على «لا رد» وعلى الاسترجاع بنفس الوقت (${spanAr(Math.max(a.from, b.from), Math.min(a.to, b.to))}). غيّر وحدة منهم.`);
    }
  }
  // At every minute somebody must be free for «الجديد». With one person nothing blocks: she takes new first, then her forced bucket (the pull's solo rule).
  if (count >= 2) {
    const all = [...slots.noAnswer, ...slots.winback];
    const edges = [...new Set(all.flatMap((s) => [s.from, s.to]))].sort((x, y) => x - y);
    for (let i = 0; i + 1 < edges.length; i++) {
      const busy = new Set(all.filter((s) => s.from <= edges[i] && s.to >= edges[i + 1]).map((s) => s.agentId));
      if (busy.size < count) continue;
      add('ALL_AGENTS_FORCED', 'forced', { kind: 'AGENTS', agentIds: agents.map((x) => x.id) }, `من ${spanAr(edges[i], edges[i + 1])} كل الموظفات مجبورات، وما في حدا على «الجديد». لازم وحدة ع الأقل تضل على الجديد.`);
      break;
    }
    // The same invariant for the new orders a special routing rule gives to some of the desk only (store, product or channel).
    for (const window of ctx.routing ?? []) {
      const takers = agents.filter((a) => (window.people ? window.people.includes(a.id) : !window.excluded.includes(a.id)));
      // Everybody takes them → the check above is this one. Nobody of the desk → not a forced hour's doing (the rule's own preview says it binds nobody).
      if (takers.length === 0 || takers.length === count) continue;
      const cuts = [...new Set([window.from, window.to, ...all.flatMap((s) => [s.from, s.to]).filter((m) => m > window.from && m < window.to)])].sort((x, y) => x - y);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const busy = new Set(all.filter((s) => s.from <= cuts[i] && s.to >= cuts[i + 1]).map((s) => s.agentId));
        if (!takers.every((a) => busy.has(a.id))) continue;
        add(
          'ROUTING_LEAVES_NEW_UNCOVERED',
          'forced',
          takers.length === 1 ? { kind: 'AGENT', agentId: takers[0].id } : { kind: 'AGENTS', agentIds: takers.map((a) => a.id) },
          `من ${spanAr(cuts[i], cuts[i + 1])} القاعدة الخاصة «${window.ruleName}»${window.scopeWordsAr ? ` (${window.scopeWordsAr})` : ''} بتعطي طلبات جديدة لـ${andAr(takers.map((a) => a.name))} بس، وهنّ مجبورات بهالوقت — فما حدا على جديدها. غيّر ساعات القاعدة أو الساعات الإجبارية.`
        );
        break;
      }
    }
  }

  /* ── the no-answer plan ── */
  const plan = settings.noAnswerPlan;
  if (plan) {
    const gap = plan.minGapMinutes;
    if (!settings.forced.noAnswer && plan.attempts.some((a) => a.when.kind === 'HANDLER_HOUR')) {
      add('PLAN_HANDLER_HOUR_WITHOUT_HOURS', 'plan', general, 'في محاولة «بساعة لا رد»، وساعات «لا رد» الإجبارية مطفية، فما بتستحق أبداً. شغّل الساعات أو غيّر وقت المحاولة.');
    }
    plan.attempts.forEach((attempt, i) => {
      const n = i + 2;
      const before = plan.attempts.slice(0, i);
      if (i > 0 && attempt.day < before[i - 1].day) add('PLAN_DAY_BACKWARDS', 'plan', general, `المحاولة ${n} يومها قبل المحاولة ${n - 1}. رتّب الأيام.`);
      if (attempt.when.kind === 'AFTER' && attempt.when.minutes < gap) {
        add('PLAN_AFTER_SHORTER_THAN_GAP', 'plan', general, `المحاولة ${n} بعد ${attempt.when.minutes} دقيقة، والفاصل الأدنى ${gap} دقيقة.`);
      }
      // Every earlier attempt of the same day, not only the one just before it.
      before.forEach((earlier, j) => {
        if (earlier.day !== attempt.day) return;
        if (earlier.when.kind === 'HANDLER_HOUR' && attempt.when.kind === 'HANDLER_HOUR') {
          add('PLAN_TWO_HANDLER_HOURS_SAME_DAY', 'plan', general, `المحاولة ${j + 2} والمحاولة ${n} بنفس اليوم وبنفس «ساعة لا رد». غيّر يوم وحدة منهم أو وقتها.`);
        }
        if (earlier.when.kind === 'AT' && attempt.when.kind === 'AT' && hhmmToMinutes(attempt.when.time)! - hhmmToMinutes(earlier.when.time)! < Math.max(gap, 1)) {
          add('PLAN_FIXED_TOO_CLOSE', 'plan', general, `المحاولة ${n} (${attempt.when.time}) لازم تكون بعد المحاولة ${j + 2} (${earlier.when.time}) بالفاصل الأدنى ع الأقل.`);
        }
      });
      const away = TURNS_AWAY[attempt.who];
      if (away !== null && away > 0 && count >= 2 && away % count === 0) {
        add('PLAN_WHO_IS_SAME_AGENT', 'plan', general, `المحاولة ${n}: مع ${count} موظفات، «${ATTEMPT_WHO_AR[attempt.who]}» بترجع لنفس الموظفة.`);
      }
    });
  }

  /* ── winback ── */
  const winback = settings.winback;
  if (winback) {
    if (winback.reasons.length === 0) add('WINBACK_NO_REASON', 'winback', general, 'ولا سبب إلغاء مفعّل، فما في إشي بينزل للاسترجاع.');
    for (const reason of winback.reasons) {
      if (CENTER_NEVER_WINBACK.includes(reason.code)) {
        add('WINBACK_FORBIDDEN_REASON', 'winback', general, `«${winbackLabel(reason.code)}» ما بينزل للاسترجاع أبداً.`);
      } else if (!SELECTABLE_WINBACK_REASONS.includes(reason.code)) {
        add('WINBACK_UNKNOWN_REASON', 'winback', general, `«${winbackLabel(reason.code)}» مش من أسباب الإلغاء اللي بتنزل للاسترجاع.`);
      }
    }
    const offerOf = new Map(ctx.offers.map((o) => [o.offerId, o]));
    const priced: { offer: OfferPrice; price: number }[] = [];
    for (const discount of winback.discounts) {
      const offer = offerOf.get(discount.offerId);
      if (!offer) {
        add('WINBACK_OFFER_UNKNOWN', 'winback', general, 'في خصم لعرض مش موجود بمنتجاتك. شيله وأعد اختياره من صفحة المنتج.');
        continue;
      }
      const price = discountedOfferPrice(offer.price, discount);
      if (price <= 0) add('WINBACK_PRICE_NOT_POSITIVE', 'winback', general, `${offer.productName}: سعر «${offer.offerName}» بعد الخصم صفر أو أقل. خفّف الخصم.`);
      else priced.push({ offer, price });
    }
    priced.sort((a, b) => a.offer.units - b.offer.units);
    for (let i = 0; i < priced.length; i++) {
      for (let j = i + 1; j < priced.length; j++) {
        const small = priced[i];
        const big = priced[j];
        if (small.offer.productId !== big.offer.productId || big.offer.units <= small.offer.units || big.price > small.price) continue;
        add('WINBACK_BIGGER_OFFER_NOT_DEARER', 'winback', general, `${big.offer.productName}: سعر «${big.offer.offerName}» (${big.price}) لازم يكون أكتر من سعر «${small.offer.offerName}» (${small.price}).`);
      }
    }
  }

  return out;
}
