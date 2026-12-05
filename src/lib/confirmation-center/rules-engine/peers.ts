import type { Condition, EngineDocument, PeerOf, Rule, Selection } from './model';

/**
 * The colleagues a rule names (MAT-2, M5) — pure, no import but types, so the conflict checker and the pull read the SAME list. A selector is ids only: the girls and the
 * roles the owner chose when he wrote the rule.
 */

const isCondition = (item: Condition | Selection): item is Condition => 'field' in item;

/** Every selector of colleagues one rule names: its `peer.*` conditions (filters and end) and the event's watch. */
export function selectorsOfRule(r: Rule): PeerOf[] {
  const out: PeerOf[] = [];
  const walk = (s: Selection | null | undefined): void => {
    for (const item of s?.items ?? []) {
      if (isCondition(item)) {
        if (item.of) out.push(item.of);
      } else walk(item);
    }
  };
  walk(r.filters);
  walk(r.end?.until);
  if (r.when.kind === 'EVENT' && r.when.watch) out.push(r.when.watch);
  return out;
}

export const selectorsOf = (doc: EngineDocument): PeerOf[] => doc.rules.flatMap(selectorsOfRule);

/** Does any rule read the team? A store with none never pays for reading it. */
export const readsTeam = (doc: EngineDocument): boolean => {
  const text = JSON.stringify(doc.rules);
  return text.includes('"team.') || text.includes('"peer.') || text.includes('PEER_DONE_QUOTA');
};
