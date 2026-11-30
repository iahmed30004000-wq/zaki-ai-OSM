import type { ValidRule } from '../confirmation-rules';
import { db } from '../db';
import { withRoleBook } from '../store-roles';
import { findConflicts, type CenterConflict } from './conflicts';
import { agentFlowOn } from './agent-flow';
import { readDeskAgents, type DeskCountry } from './desk-context';
import { routingNames, routingWindowsOf } from './rules-view';
import { centerAt, readStoreCenter } from './store-settings';

/**
 * THE OTHER SIDE OF «AT LEAST ONE ON NEW» (stage 5): a special routing rule being written, judged against the forced hours the
 * store has saved — in force and waiting. The same validator as the rules centre's save (`findConflicts`), asked only for the
 * conflict this rule would cause. A store with no forced hour reads nothing more and is never refused here.
 *
 * ONLY WHEN THE STORE'S NEW FLOW IS ON (`agentFlowOn`, fails closed): with it off nothing is judged and the doors are as before.
 * THROWS on a failed read: the rule is not saved unjudged.
 */
export async function forcedHourConflictsOf(ask: {
  companyId: string;
  storeId: string;
  country: DeskCountry;
  rule: ValidRule;
  nowMs: number;
  seesNames: boolean;
}): Promise<CenterConflict[]> {
  const { rule } = ask;
  if (rule.kind !== 'ROUTING' || (rule.phase !== null && rule.phase !== 'NEW')) return [];
  // The girls' new flow is OFF (or unreadable — it fails closed): the old doors behave exactly as they always did.
  if (!(await agentFlowOn(ask.companyId, ask.storeId))) return [];
  const { doc } = await readStoreCenter(db, ask.companyId, ask.storeId);
  const { rule: inForce, pending } = centerAt(doc, ask.nowMs);
  const judged = [inForce, ...(pending ? [pending.rule] : [])].filter((s) => s.forced.noAnswer || s.forced.winback);
  if (judged.length === 0) return [];
  const desk = await readDeskAgents(ask.companyId, ask.storeId, ask.country);
  const agents = ask.seesNames ? desk : desk.map((a, i) => ({ ...a, name: `الموظفة رقم ${i + 1} بالدور` }));
  const [withBook] = await withRoleBook(db, ask.companyId, [rule]);
  const names = await routingNames(ask.companyId, rule.productId ? [rule.productId] : []);
  const routing = routingWindowsOf(withBook, { storeId: ask.storeId, now: new Date(ask.nowMs), timezone: ask.country.timezone, names });
  if (routing.length === 0) return [];
  const found = judged.flatMap((settings) => findConflicts(settings, { agents, offers: [], routing }).filter((c) => c.code === 'ROUTING_LEAVES_NEW_UNCOVERED'));
  return found.filter((c, i) => found.findIndex((x) => x.messageAr === c.messageAr) === i);
}
