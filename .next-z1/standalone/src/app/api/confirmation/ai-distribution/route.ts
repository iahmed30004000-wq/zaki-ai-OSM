import { NextResponse } from 'next/server';
import { assistantByKey, AI_ASSIST_KEY } from '@/lib/ai-assistants';
import { tooManyAiCalls } from '@/lib/ai-rate';
import { apiErrorResponse } from '@/lib/api-error';
import { can, requirePermission } from '@/lib/authorization';
import { requireContext } from '@/lib/geo-context';
import { requireAssistant } from '@/lib/require-assistant';
import { AI_FAILURE_AR } from '@/lib/confirmation-center/ai-model';
import { askAiForSuggestions, type AiAskResult } from '@/lib/confirmation-center/ai-suggest';
import { readAiView } from '@/lib/confirmation-center/ai-view';

/**
 * GET/POST /api/confirmation/ai-distribution — the AI mode of the current store (stage 7).
 *
 *  · GET  → whether the mode is on, the suggestions waiting, the decision log (order, agent, discount, reason, what became of it) and what the AI reads and may
 *           never break. `confirmation.supervise`, the key of «التوزيع»: an agent is refused.
 *  · POST → «اسأل الذكاء»: one ask, and its suggestions. It moves no order. `confirmation.supervise` + `confirmation.reassign` + «المساعدين الأذكياء». A store
 *           that is not in AI mode answers 409 and no model is called.
 */

const OFF_AR = 'الوضع الذكي مطفي بهالمتجر، فما انبعت إشي لأي نموذج.';

function messageOf(result: AiAskResult): string {
  switch (result.status) {
    case 'OFF':
      return OFF_AR;
    case 'NOBODY_ON_DUTY':
      return 'ما في موظفة مسجّلة بداية دوامها هلق، فما سألنا الذكاء.';
    case 'EMPTY_QUEUE':
      return 'ما في طلبات مستحقة بالطابور هلق، فما سألنا الذكاء.';
    case 'FALLBACK':
      return `${AI_FAILURE_AR[result.code]}. التوزيع ماشي بالقواعد.`;
    case 'ANSWERED':
      return result.suggested > 0
        ? `وصلت ${result.suggested} اقتراحات${result.discarded > 0 ? `، وانرمى ${result.discarded} لأنهم بيكسروا حد` : ''}.`
        : 'ما طلع ولا اقتراح صالح. التوزيع ماشي بالقواعد.';
  }
}

export async function GET() {
  try {
    const { companyId, storeId, country } = await requireContext();
    const viewer = await requirePermission('confirmation.supervise');
    const view = await readAiView({ companyId, storeId, timezone: country.timezone, now: new Date() });
    const mayApply = can(viewer, 'confirmation.reassign');
    return NextResponse.json({ ai: view, canApply: mayApply, canAsk: mayApply && can(viewer, AI_ASSIST_KEY) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST() {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    await requirePermission('confirmation.supervise');
    await requireAssistant(assistantByKey('distribution')!);
    const limited = tooManyAiCalls('distribution', companyId, user.id, 6);
    if (limited) return limited;

    const result = await askAiForSuggestions({ companyId, storeId, country, userId: user.id, now: new Date() });
    const errorAr = result.status === 'OFF' ? OFF_AR : null;
    if (errorAr) return NextResponse.json({ error: errorAr, errorAr, code: 'AI_MODE_OFF' }, { status: 409 });
    const view = await readAiView({ companyId, storeId, timezone: country.timezone, now: new Date() });
    return NextResponse.json({ result, messageAr: messageOf(result), ai: view });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
