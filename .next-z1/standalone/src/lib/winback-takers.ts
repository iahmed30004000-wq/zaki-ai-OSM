import { readDeskAgents, type DeskCountry } from './confirmation-center/desk-context';
import { bulkAgents, type BulkAgent } from './winback-bulk';

/**
 * WHO TAKES WIN-BACK under a store's new rules (the confirmation centre, 2.7: «توزيع تلقائي بالتساوي على اللي بتاخد استرجاع، وكل وحدة
 * إلها قايمتها»): the people of the store's desk whose turn says «بتاخد استرجاع» (`desk-context.ts`, the seats), who may also be handed
 * an order (`bulkAgents`, the question the bulk run asks). Nobody is added by name here.
 */
export async function winbackTakers(scope: { companyId: string; storeId: string }, country: DeskCountry): Promise<BulkAgent[]> {
  const [desk, agents] = await Promise.all([readDeskAgents(scope.companyId, scope.storeId, country), bulkAgents(scope)]);
  const takes = new Set(desk.filter((a) => a.takesWinback).map((a) => a.id));
  return agents.filter((a) => takes.has(a.id));
}

/**
 * EVEN — pure. Each order in turn goes to whoever has the fewest open rows on her list at that moment (what she holds now counts);
 * a tie goes to the one listed first. Nobody to take: nothing is dealt.
 */
export function dealEvenly<T>(items: readonly T[], takers: ReadonlyArray<{ id: string; listOpen: number }>): { item: T; agentId: string }[] {
  if (takers.length === 0) return [];
  const load = takers.map((t) => ({ id: t.id, open: t.listOpen }));
  return items.map((item) => {
    const to = load.reduce((best, a) => (a.open < best.open ? a : best));
    to.open += 1;
    return { item, agentId: to.id };
  });
}
