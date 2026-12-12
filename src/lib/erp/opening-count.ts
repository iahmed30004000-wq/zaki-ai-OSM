/**
 * THE OPENING COUNT OF A COUNTRY — the gate in front of «شغّال» (S27).
 *
 * A country may be turned to ON (the counter decides) only after the opening count of its warehouses has been done and approved: until then the counters hold what the shadow wrote, which is
 * a mirror to compare, not a stock to trust. S27 builds that count; until it exists no country can have done it, so the answer is «no» for every country and the screen keeps «شغّال» shut with the
 * reason below. The switch's door (`switches.ts`) refuses ON on its own, whatever the screen shows: a button that is only greyed is not a lock.
 */
export const OPENING_COUNT_REASON = 'ما بينفتح قبل ما يخلص الجرد الافتتاحي لمخازن هالبلد ويتعتمد.';

export async function openingCountDone(_countryId: string): Promise<boolean> {
  return false; // S27 replaces this with the approved count of the country's warehouses
}
