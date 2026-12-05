import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { apiErrorResponse } from '@/lib/api-error';
import { readReturnsMode } from '@/lib/confirmation-queue';
import { routingWhereForPuller } from '@/lib/routing-staff';
import { readEngineDesk } from '@/lib/confirmation-center/rules-engine/desk';
import { agentFlowOn } from '@/lib/confirmation-center/agent-flow';
import { checkedInToday } from '@/lib/confirmation-center/center-pull';
import { readDeskAgents } from '@/lib/confirmation-center/desk-context';
import { rulesEngineOn, winbackPullOn } from '@/lib/confirmation-center/rules-engine/engine-switch';
import { ENGINE_LIMITS } from '@/lib/confirmation-center/rules-engine/model';
import { poolReadingFor, prepareEngine, queueOf, resolveFor } from '@/lib/confirmation-center/rules-engine/pull';
import { momentOf } from '@/lib/confirmation-center/rules-engine/resolve';
import { isWorking } from '@/lib/confirmation-center/rules-engine/segments';
import { engineAt } from '@/lib/confirmation-center/rules-engine/storage';
import { buildCheck } from '@/lib/confirmation-center/rules-engine/views';
import { PULL_BUCKETS } from '@/lib/confirmation-center/settings-model';
import { centerAt, readStoreCenter } from '@/lib/confirmation-center/store-settings';
import { openReadDoor, refuse } from '@/app/api/settings/confirmation-center/rules-engine/read-door';

/**
 * GET /api/settings/confirmation-center/rules-engine/check?agentId= — «افحص موظفة (بالمحرك)» (RE3f): «لو ضغطت اسحب هلّق» — what the pull would do for her RIGHT NOW under the engine, and what
 * stops her, one Arabic sentence each: the girls' flow off · the engine off · the manual mode · the account off, a rest day, outside her hours, not checked in · every quota used.
 *
 * The answer comes from the pull's own functions — `prepareEngine` and `resolveFor` (THE resolver, on her real counters and the real queue facts), `queueOf` for the waiting numbers on the
 * pull's own predicates — never a copy of them. WRITES NOTHING: no claim, no history line, no audit. No customer field exists in the answer: ids, minutes, bucket keys, rule names, numbers,
 * and the order conditions of the rules (about the order, never about a person). The name of the girl only with `users.view`.
 */
const NO_AGENT_AR = 'اختار موظفة من القائمة.';
const UNKNOWN_AGENT_AR = 'الموظفة مش على طاولة هالمتجر.';

export async function GET(req: Request) {
  try {
    const gate = await openReadDoor('check');
    if (gate.refusal) return gate.refusal;
    const { ctx, stored, seesNames } = gate.open;
    const { companyId, storeId, country } = ctx;
    const agentId = new URL(req.url).searchParams.get('agentId') ?? '';
    if (!ENGINE_LIMITS.idPattern.test(agentId)) return refuse(400, 'AGENT_REQUIRED', NO_AGENT_AR);

    const now = new Date();
    const desk = await readDeskAgents(companyId, storeId, country);
    const turn = desk.findIndex((a) => a.id === agentId);
    if (turn < 0) return refuse(404, 'AGENT_NOT_FOUND', UNKNOWN_AGENT_AR);
    const puller = desk[turn];

    const saved = centerAt((await readStoreCenter(db, companyId, storeId)).doc, now.getTime()).rule;
    const [flowOn, engineOn, winbackOn, onDuty] = await Promise.all([agentFlowOn(companyId, storeId), rulesEngineOn(companyId, storeId), winbackPullOn(companyId, storeId), checkedInToday(desk, companyId, country.timezone, now)]);
    // The settings exactly as the pull reads them: a win-back pull ON with no saved order deals the default four.
    const settings = winbackOn && saved.pullOrder === null ? { ...saved, pullOrder: [...PULL_BUCKETS] } : saved;
    const moment = momentOf(now, country.timezone);

    const [agent] = await readEngineDesk(db, {
      companyId, storeId, userIds: [agentId], now,
      country: { timezone: country.timezone, workHoursStart: country.workHoursStart ?? '00:00', workHoursEnd: country.workHoursEnd ?? '23:59', weekendDays: country.weekendDays },
    });
    const stops: string[] = [];
    if (!flowOn) stops.push('تدفّق الموظفات الجديد مطفي بهالمتجر — السحب بالطريقة القديمة والمحرك مش مسؤول.');
    else if (!engineOn) stops.push('محرك القواعد مطفي بهالمتجر — السحب بالإعدادات القديمة.');
    else if (saved.mode === 'MANUAL') stops.push('الوضع يدوي — الطلبات بتتوزّع من شاشة التوزيع مش بالسحب.');
    if (agent) {
      if (agent.disabled) stops.push('حسابها مش فعّال — ما بتقدر تسحب.');
      else if (agent.restDays.includes(moment.weekday)) stops.push('اليوم يوم راحتها — ما بتسحب.');
      else if (!isWorking(agent, moment.weekday, moment.minute)) stops.push('هلق برّا ساعات دوامها — ما بتسحب.');
      else if (!onDuty.some((a) => a.id === agentId)) stops.push('ما سجّلت دخول اليوم — ما بتسحب قبل ما تسجّل.');
    }

    const scope = { companyId, storeId };
    const calendar = () => ({ workHoursStart: country.workHoursStart as string, workHoursEnd: country.workHoursEnd as string, weekendDays: country.weekendDays ?? [], timezone: country.timezone });
    // The engine is asked only where the pull would ask it; a flow, engine or mode that is off leaves today's pull, and the sentence says so.
    const engineReads = flowOn && engineOn && saved.mode !== 'MANUAL';
    const prepared = engineReads ? await prepareEngine({ companyId, storeId, userId: agentId, country, now, settings, onDuty, puller }) : null;
    let answer = null;
    const waiting: Partial<Record<'NEW' | 'DEFERRED_DUE' | 'NO_ANSWER_DUE' | 'WINBACK_NEW' | 'WINBACK_OLD' | 'RETURNS', number>> = {};
    if (prepared) {
      const returns = (await readReturnsMode(db, companyId, { now, calendar })) ?? undefined;
      const only = (await routingWhereForPuller({ scope, userId: agentId, cal: calendar(), now })) ?? undefined;
      const pick = { scope, now, forUserId: agentId, returns, only };
      // The pull's own pool reading, read once: the resolver and the waiting numbers below see the same win-back and returns baskets the real pull deals from (G24).
      const pool = await poolReadingFor({ companyId, storeId, userId: agentId, country, now, puller });
      answer = await resolveFor(db, pick, { companyId, storeId, userId: agentId, country, now, pool: prepared.reads.pool ? pool : undefined }, prepared);
      const { count } = await queueOf(db, pick, { counts: true, oldest: false, pool: true }, pool);
      for (const bucket of ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK_NEW', 'WINBACK_OLD', 'RETURNS'] as const) waiting[bucket] = count[bucket];
    }
    const document = engineAt(stored, now.getTime()).inForce;
    const result = buildCheck({
      agentId, turn: turn + 1, nameAr: seesNames ? puller.name : null, at: now, stops,
      resolved: answer?.resolved ?? null, context: answer?.context ?? null, rules: document.rules, waiting, planned: settings.noAnswerPlan !== null,
    });
    return NextResponse.json(result);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
