import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireContext } from '@/lib/geo-context';
import { can } from '@/lib/authorization';
import { apiErrorResponse } from '@/lib/api-error';
import { cadenceWorkWindow } from '@/lib/no-answer-cadence';
import { assistantByKey } from '@/lib/ai-assistants';
import { tooManyAiCalls } from '@/lib/ai-rate';
import { requireAssistant } from '@/lib/require-assistant';
import { requireRulesEdit } from '@/lib/confirmation-center/rules-doors';
import { readDeskAgents } from '@/lib/confirmation-center/desk-context';
import { centerAt, readStoreCenter } from '@/lib/confirmation-center/store-settings';
import { readDoorContext } from '@/lib/confirmation-center/rules-engine/door-context';
import { engineAt, readEngineDocument } from '@/lib/confirmation-center/rules-engine/storage';
import { baseStateOf } from '@/lib/confirmation-center/rules-engine/today';
import { readYesterday } from '@/lib/confirmation-center/rules-engine/dryrun';
import { EMPTY_DAY_AR, LIMITS_AR, SMALL_SAMPLE_AR } from '@/lib/confirmation-center/rules-engine/dryrun/words';
import { readAllPulls } from '@/lib/confirmation-center/rules-engine/performance/read';
import { readGameNumbers } from '@/lib/game-numbers-store';
import { rulesFactsOf } from '@/lib/confirmation-center/rules-engine/ai-templates/facts';
import { buildRulesPayload } from '@/lib/confirmation-center/rules-engine/ai-templates/payload';
import { RULES_FAILURE_AR, askRulesModel, dryRunSuggestions, judgeSuggestions } from '@/lib/confirmation-center/rules-engine/ai-templates/suggest';
import { EMPTY_ENGINE_DOCUMENT } from '@/lib/confirmation-center/rules-engine/model';
import { refuse } from '@/app/api/settings/confirmation-center/rules-engine/read-door';

/**
 * POST /api/settings/confirmation-center/rules-engine/ai-suggest — «اقترح عليّ» (P5b): the model reads the store's AGGREGATED numbers of the last days (counts per basket, hour and weekday — no name, phone,
 * address, order, agent, product, source or money) and suggests up to four pull rules, each with its reason. It WRITES NOTHING AND ACTIVATES NOTHING:
 *   · every suggestion is an ordinary rule built from a fixed form and checked by `validateRule`, then judged by the guard as a save it would be (a refused one is dropped and counted; the camera's warnings travel with it);
 *   · each is replayed on yesterday («جرّب على أمس») under the document in force and under the document with it — counts only, never a guess when the time budget did not reach it;
 *   · the owner presses «احفظ» in the editor, which saves through the ordinary door (`PUT …/rules-engine`, `SAVE_RULE`) like any rule he wrote, and chooses who it is for.
 * Asks `confirmation.rules_edit` AND `ai.assist` (the assistant «كاتب القواعد»), at most three answers a minute per person, and the provider's own daily / monthly ceiling. A model that is missing, late
 * or unreadable is an honest `aiFailure` with 200 — the owner keeps writing by hand.
 */
const TIME_BUDGET_MS = 8_000;
const STORE_AR = 'اختار متجر من فوق أول.';
const UNREADABLE_AR = 'قواعد المحرك الجديد المحفوظة لهالمتجر مش مفهومة لهالنسخة من النظام، فما بنقترح فوقها.';
const DAY_MS = 86_400_000;
const APPLIES_AR = 'الاقتراح ما بيحفظ ولا بيفعّل شي. لما تحفظه من المحرر بتختار مين بتشمل.';

export async function POST(): Promise<Response> {
  try {
    const { user, companyId, storeId, country } = await requireContext();
    const editor = await requireRulesEdit();
    await requireAssistant(assistantByKey('rules')!);
    const limited = tooManyAiCalls('rules', companyId, user.id, 3);
    if (limited) return limited;
    if (!storeId) return refuse(400, 'STORE_REQUIRED', STORE_AR);

    const stored = await readEngineDocument(db, companyId, storeId);
    if (stored.unreadable) return refuse(409, 'CENTER_UNREADABLE', UNREADABLE_AR);
    const now = new Date();
    const doc = engineAt(stored.doc, now.getTime()).inForce ?? EMPTY_ENGINE_DOCUMENT;
    const seesNames = can(editor, 'users.view');

    // The owner's two numbers («أرقام اللعبة»): how many days of aggregates the model sees, and how many suggestions come back. Defaults 14 and 4.
    const { aiFactsDays: days, aiSuggestMax: max } = await readGameNumbers(db, companyId, now.getTime());
    const people = await readDeskAgents(companyId, storeId, country);
    const pulls = await readAllPulls(db, { companyId, storeId, timezone: country.timezone }, { from: new Date(now.getTime() - days * DAY_MS), to: now });
    const facts = rulesFactsOf(pulls.orders, people.length, days);
    const basis = { days: facts.days, pulled: facts.total.pulled, confirmed: facts.total.confirmed, truncated: pulls.truncated };
    const stamp = now.getTime().toString(36);
    const answer = await askRulesModel(companyId, buildRulesPayload(facts, doc.rules.length, max), stamp, max);
    if (!answer.ok) return NextResponse.json({ storeId, suggestions: [], dropped: 0, refused: 0, aiFailure: { code: answer.code, messageAr: RULES_FAILURE_AR[answer.code] } });

    const context = await readDoorContext({ companyId, storeId, country, seesNames, now });
    const { judged, refused } = judgeSuggestions(doc, answer.suggestions, { ...context, instant: now }, people.map((p) => p.id));

    if (judged.length === 0) return NextResponse.json({ storeId, basis, dropped: answer.dropped, refused, aiFailure: null, suggestions: [], limitsAr: LIMITS_AR, appliesToAr: APPLIES_AR });

    const saved = centerAt((await readStoreCenter(db, companyId, storeId)).doc, now.getTime()).rule;
    const hours = cadenceWorkWindow(country.workHoursStart, country.workHoursEnd);
    const baseAt = (agentId: string, minute: number) => baseStateOf(saved, people, null, { puller: people.find((p) => p.id === agentId) ?? people[0], minute });
    const world = await readYesterday(db, {
      companyId, storeId, userIds: people.map((p) => p.id), now, baseAt,
      country: { timezone: country.timezone, workHoursStart: hours.start, workHoursEnd: hours.end, weekendDays: country.weekendDays },
    });
    const empty = world.orders.length === 0 || world.pulls.length === 0;
    const seats = people.map((p, i) => ({ id: p.id, turn: i + 1, name: p.name }));
    const nameOf = (id: string): string => {
      const seat = seats.find((s) => s.id === id);
      return seat ? (seesNames ? seat.name : `الموظفة رقم ${seat.turn} بالدور`) : 'موظفة';
    };
    const deadline = Date.now() + TIME_BUDGET_MS;
    const dry = empty ? judged.map(() => null) : dryRunSuggestions(world, doc, judged, nameOf, () => Date.now() > deadline);

    return NextResponse.json({
      storeId,
      basis,
      dropped: answer.dropped,
      refused,
      aiFailure: null,
      suggestions: judged.map((j, i) => ({
        rule: j.rule,
        reasonAr: j.reasonAr,
        warnings: j.warnings.map((w) => ({ code: w.code, messageAr: w.messageAr })),
        dryRun: dry[i] && { ...dry[i], smallSampleAr: dry[i]!.smallSample ? SMALL_SAMPLE_AR : null },
        dryRunAr: dry[i] ? null : empty ? EMPTY_DAY_AR : 'ما لحقنا نجرّبها على أمس بوقت التجربة — جرّبها من «جرّب على أمس» قبل ما تحفظها.',
      })),
      limitsAr: LIMITS_AR,
      appliesToAr: APPLIES_AR,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
