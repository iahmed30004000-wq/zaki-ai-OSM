/**
 * The desk's own reads of the contact attempts — the ones the round/plan tests count.
 * The card facts (Part 4) read the attempts once more, on purpose, for «who called, when, how»:
 * that read names the caller (`select.employee`), the desk's own reads never do. Tests that
 * guard «ONE read for the whole desk» count the desk's reads and leave the facts read to its own tests.
 */
type Calls = { mock: { calls: unknown[][] } };

export function deskAttemptReads(findMany: Calls): unknown[][] {
  return findMany.mock.calls.filter((c) => {
    const arg = c[0] as { select?: Record<string, unknown> } | undefined;
    return !(arg?.select && 'employee' in arg.select);
  });
}
