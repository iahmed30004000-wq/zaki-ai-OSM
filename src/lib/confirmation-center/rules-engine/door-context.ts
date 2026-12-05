import { db } from '../../db';
import { cadenceWorkWindow } from '../../no-answer-cadence';
import { readDeskAgents, type DeskCountry } from '../desk-context';
import { centerAt, readStoreCenter } from '../store-settings';
import { findEngineConflicts, type EngineConflict } from './conflicts';
import { readEngineDesk } from './desk';
import type { GuardContext } from './guard';
import { engineAt, type EngineStoreDocument } from './storage';
import { baseStateOf } from './today';

/**
 * WHAT THE ENGINE'S DOOR JUDGES AGAINST (RE2a1): the real desk of the store (hours, rest days, roles, accounts — `readEngineDesk`) and today's base rules as data
 * (`baseStateOf`), read once per request. Everything is ids and times; a name reaches the conflict sentences only when the viewer may read names (`seesNames`) —
 * otherwise she is «الموظفة رقم N», exactly as the sibling door says it. Read only.
 */
export async function readDoorContext(ask: { companyId: string; storeId: string; country: DeskCountry; seesNames: boolean; now: Date }): Promise<Omit<GuardContext, 'instant'>> {
  const { companyId, storeId, country, now } = ask;
  const people = await readDeskAgents(companyId, storeId, country);
  const window = cadenceWorkWindow(country.workHoursStart, country.workHoursEnd);
  const facts = await readEngineDesk(db, {
    companyId,
    storeId,
    userIds: people.map((p) => p.id),
    country: { timezone: country.timezone, workHoursStart: window.start, workHoursEnd: window.end, weekendDays: country.weekendDays },
    now,
  });
  const nameOf = new Map(people.map((p, i) => [p.id, ask.seesNames ? p.name : `الموظفة رقم ${i + 1} بالدور`]));
  const agents = facts.map((f) => ({ ...f, nameAr: nameOf.get(f.id) ?? '' }));
  const settings = centerAt((await readStoreCenter(db, companyId, storeId)).doc, now.getTime()).rule;
  const bare = people.length > 0 ? baseStateOf(settings, people, null, { puller: people[0], minute: 720 }) : { buckets: ['NEW' as const], filters: {}, caps: {}, stack: {} };
  const base = settings.noAnswerPlan ? { ...bare, planMinGapMinutes: settings.noAnswerPlan.minGapMinutes } : bare;
  return { desk: { timezone: country.timezone, agents }, base };
}

/** What is wrong with the stored store RIGHT NOW: the document in force as of `now`, and the pending one as it will stand at its own moment. */
export function conflictsOfStored(stored: EngineStoreDocument | null, context: Omit<GuardContext, 'instant'>, now: Date): { inForce: EngineConflict[]; pending: EngineConflict[] } {
  const at = engineAt(stored, now.getTime());
  const judge = (document: typeof at.inForce, instant: Date) => findEngineConflicts({ document }, context.desk, context.base, context.facts, instant);
  return { inForce: judge(at.inForce, now), pending: at.pending ? judge(at.pending.document, new Date(at.pending.effectiveAt)) : [] };
}
