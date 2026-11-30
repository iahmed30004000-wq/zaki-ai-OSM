import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { logAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { catalogItem } from '@/lib/permission-catalog';
import { requireModeSwitch, requireRulesView } from '@/lib/confirmation-center/rules-doors';
import { AGENT_FLOWS, agentFlowOf, type AgentFlow } from '@/lib/confirmation-center/settings-model';
import { CenterUnreadable, centerAt, changeStoreCenter, documentWithAgentFlow, readStoreCenter } from '@/lib/confirmation-center/store-settings';

/**
 * GET/PUT /api/settings/confirmation-center/agent-flow — THE SWITCH OF THE GIRLS' NEW FLOW, FOR THE CURRENT STORE.
 *
 *  · GET (`confirmation.rules_view`) → which flow the store's agents are on, and whether the viewer may move it.
 *  · PUT { flow: 'OLD' | 'NEW' } (`confirmation.rules_view` AND `confirmation.mode_switch`) → at once, under the settings row
 *    lock, in every version the store keeps (`documentWithAgentFlow`): no «when», no conflict check, nothing else of the rules
 *    moves — «إطفاء» must never be refused because some other rule is wrong. Saying the value it already has writes nothing.
 *    One audit row per change: who, when, the store, from and to.
 */

const PRESSES_PER_WINDOW = 30;
const WINDOW_MS = 60_000;
const TOO_MANY = 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب';
const BAD_FLOW_AR = 'الاختيار لازم يكون الشاشة القديمة أو الجديدة.';
const UNREADABLE_AR = 'إعدادات هالمتجر المحفوظة مش مفهومة لهالنسخة من النظام، فشاشة البنات الجديدة مطفية وما بنكتب فوقها. راجع المبرمج.';
const SWITCH_KEY = 'confirmation.mode_switch';

function refuse(status: number, code: string, errorAr: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: errorAr, errorAr, code, ...extra }, { status });
}

function limited(key: string) {
  const limit = rateLimit(key, PRESSES_PER_WINDOW, WINDOW_MS);
  return limit.allowed ? null : NextResponse.json({ error: TOO_MANY, errorAr: TOO_MANY, code: 'RATE_LIMITED' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } });
}

const answer = (storeId: string, flow: AgentFlow, canSwitch: boolean, unreadable: boolean) => ({
  agentFlow: { storeId, flow, canSwitch, unreadable, switchKeyLabel: catalogItem(SWITCH_KEY)?.ar ?? SWITCH_KEY },
});

export async function GET() {
  try {
    const { user, companyId, storeId } = await requireContext();
    const viewer = await requireRulesView();
    const slow = limited(`confirmation-agent-flow:${user.id}`);
    if (slow) return slow;

    const { doc, unreadable } = await readStoreCenter(db, companyId, storeId);
    return NextResponse.json(answer(storeId, agentFlowOf(centerAt(doc, Date.now()).rule), can(viewer, SWITCH_KEY), unreadable));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(req: Request) {
  try {
    const { user, companyId, storeId } = await requireContext();
    await requireModeSwitch();
    const slow = limited(`confirmation-agent-flow-save:${user.id}`);
    if (slow) return slow;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', 'اختار متجر من فوق أول.');

    const body = (await req.json().catch(() => null)) as { flow?: unknown } | null;
    const flow = (AGENT_FLOWS as readonly unknown[]).includes(body?.flow) ? (body!.flow as AgentFlow) : null;
    if (!flow) return refuse(400, 'INVALID_AGENT_FLOW', BAD_FLOW_AR, { field: 'flow' });

    const now = Date.now();
    let from: AgentFlow = 'OLD';
    const { written } = await changeStoreCenter(companyId, storeId, (stored) => {
      from = agentFlowOf(centerAt(stored, now).rule);
      return from === flow ? null : documentWithAgentFlow(stored, flow, now, user.id);
    });
    if (written) {
      await logAudit({
        companyId, userId: user.id, action: 'CONFIRMATION_AGENT_FLOW_SWITCHED', entity: 'Store', entityId: storeId,
        previousData: { agentFlow: from }, newData: { agentFlow: flow },
      });
    }
    return NextResponse.json(answer(storeId, flow, true, false));
  } catch (error) {
    if (error instanceof CenterUnreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    return apiErrorResponse(error);
  }
}
