import { db } from '../db';
import { AI_APPLY_AR } from './ai-apply';
import { REPLACED_CODE, readAiLog, type AiDecisionStatus } from './ai-log';
import { AI_FAILURE_AR } from './ai-model';
import { hhmm } from './ai-payload';
import { minuteOf, sameStoreDay } from './ai-state';
import type { CenterMode, PullBucket } from './settings-model';
import { centerAt, readStoreCenter } from './store-settings';

/**
 * WHAT THE AI CARD OF «التوزيع» SHOWS — every word of it written here, so the screen decides nothing. For the owner and the supervisor (the doors ask their keys).
 * Reads only. No customer's name, phone or address is read: an order is its number.
 */

export const AI_BUCKET_AR: Record<PullBucket, string> = { NEW: 'جديد', DEFERRED_DUE: 'مؤجل مستحق', NO_ANSWER_DUE: 'لا رد مستحق', WINBACK: 'استرجاع', NO_ANSWER_EARLY: 'لا رد قبل موعده' };

export const AI_STATUS_AR: Record<AiDecisionStatus, string> = {
  SUGGESTED: 'اقتراح بانتظارك',
  APPLIED: 'اتنفّذ',
  DISCARDED: 'انرمى: بيكسر حد',
  STALE: 'ما عاد صالح',
  FAILED: 'ما إجا جواب — التوزيع بالقواعد',
};

const CODE_AR: Record<string, string> = { ...AI_APPLY_AR, ...AI_FAILURE_AR, [REPLACED_CODE]: 'إجا جواب أحدث منه' };

export const AI_READS_AR: readonly string[] = [
  'نسبة رد الزبائن حسب الساعة',
  'تأكيدات ورفض كل موظفة على كل منتج (برموز مؤقتة)',
  'كم طلب للزبون انسلّم وكم رجع (أعداد بس)',
  'حمل كل موظفة وحد إيدها وساعاتها الإجبارية',
  'أسباب الإلغاء ونتائج الاسترجاع (أعداد)',
  'ولا اسم، ولا هاتف، ولا عنوان، ولا مدينة، ولا ملاحظة — لا لزبون ولا لموظفة',
];

export const AI_NEVER_BREAKS_AR: readonly string[] = [
  'وحدة ع الأقل بتضل على «الجديد»',
  'خطة «لا رد»: الفاصل الأدنى واليوم والوقت ومين بياخد المحاولة',
  'الساعات الإجبارية وساعات الدوام',
  'حد اليد',
  'خصم الاسترجاع: خصم القاعدة أو أقل، وأبداً مش أكتر',
  'ما بيحرّك طلب لحاله: كل تنفيذ بكبسة شخص معه صلاحية التحويل',
];

const MODE_AR: Record<CenterMode, string> = { RULES: 'بالقواعد', MANUAL: 'يدوي', AI: 'ذكي' };

export const AI_ON_AR = 'الذكاء بيقترح، والتنفيذ بكبسة منك. السحب ماشي بالقواعد متل ما هو.';
export const AI_OFF_AR = 'الوضع الذكي مطفي — ما بينبعت إشي لأي نموذج.';

export interface AiViewRow {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  agentName: string | null;
  bucketAr: string | null;
  atAr: string | null;
  /** Its time has come (or it named none). */
  ready: boolean;
  discountAr: string | null;
  reason: string | null;
  status: AiDecisionStatus;
  statusAr: string;
  whyAr: string | null;
  createdAt: string;
  decidedByName: string | null;
}

export interface AiView {
  aiOn: boolean;
  modeAr: string | null;
  lineAr: string;
  suggestions: AiViewRow[];
  log: AiViewRow[];
  reads: readonly string[];
  neverBreaks: readonly string[];
}

const discountAr = (raw: unknown): string | null => {
  const d = raw as { kind?: unknown; value?: unknown } | null;
  if (!d || typeof d.value !== 'number') return null;
  return d.kind === 'PERCENT' ? `خصم ${d.value}%` : `خصم ${d.value}`;
};

export async function readAiView(ask: { companyId: string; storeId: string; timezone: string; now: Date }): Promise<AiView> {
  const { companyId, storeId, timezone, now } = ask;
  const stored = await readStoreCenter(db, companyId, storeId);
  const mode = stored.unreadable ? null : centerAt(stored.doc, now.getTime()).rule.mode;
  const aiOn = mode === 'AI';
  const rows = await readAiLog({ companyId, storeId });

  const ids = <T>(pick: (r: (typeof rows)[number]) => T | null) => [...new Set(rows.map(pick).filter((v): v is T => v !== null))];
  const orderIds = ids((r) => r.orderId);
  const userIds = [...new Set([...ids((r) => r.agentId), ...ids((r) => r.decidedById)])];
  const [orders, users] = await Promise.all([
    orderIds.length ? db.order.findMany({ where: { companyId, storeId, id: { in: orderIds } }, select: { id: true, orderNumber: true } }) : [],
    userIds.length ? db.user.findMany({ where: { companyId, id: { in: userIds } }, select: { id: true, name: true } }) : [],
  ]);
  const numberOf = new Map(orders.map((o) => [o.id, o.orderNumber]));
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  const minute = minuteOf(now, timezone);

  const view = rows.map((r): AiViewRow => {
    const status = r.status as AiDecisionStatus;
    return {
      id: r.id,
      orderId: r.orderId,
      orderNumber: r.orderId ? (numberOf.get(r.orderId) ?? null) : null,
      agentName: r.agentId ? (nameOf.get(r.agentId) ?? null) : null,
      bucketAr: r.bucket ? (AI_BUCKET_AR[r.bucket as PullBucket] ?? null) : null,
      atAr: r.atMinute === null ? null : hhmm(r.atMinute),
      ready: r.atMinute === null || r.atMinute <= minute,
      discountAr: discountAr(r.discount),
      reason: r.reason,
      status,
      statusAr: AI_STATUS_AR[status] ?? r.status,
      whyAr: r.refusalCode ? (CODE_AR[r.refusalCode] ?? null) : null,
      createdAt: r.createdAt.toISOString(),
      decidedByName: r.decidedById ? (nameOf.get(r.decidedById) ?? null) : null,
    };
  });

  // Offered only while the store is in AI mode, and only on the day it was made: switched off, nothing is waiting to be pressed.
  const open = aiOn ? view.filter((v, i) => v.status === 'SUGGESTED' && sameStoreDay(rows[i].createdAt, now, timezone)) : [];

  return {
    aiOn,
    modeAr: mode ? MODE_AR[mode] : null,
    lineAr: aiOn ? AI_ON_AR : AI_OFF_AR,
    suggestions: open,
    // A waiting line that is not offered (switched off, or from an earlier day) does not read as «بانتظارك».
    log: view.map((v) =>
      v.status === 'SUGGESTED' && !open.includes(v) ? { ...v, statusAr: AI_STATUS_AR.STALE, whyAr: aiOn ? 'من يوم سابق' : 'الوضع الذكي مطفي' } : v
    ),
    reads: AI_READS_AR,
    neverBreaks: AI_NEVER_BREAKS_AR,
  };
}
