/**
 * «طُبِّق مباشرةً» IS SAID ONCE IT IS TRUE (A-019, audit F-49).
 *
 * A change request raised by somebody who may decide it is approved on the spot by the raising door
 * (`POST /api/orders/:id/change-requests`, `readyToApply`), and carried out by a SECOND call the browser makes (the order's
 * PATCH, the hold door, the stand-down door). The decision note was written by the first call already saying
 * «طُبِّق مباشرةً — …», so when the second call never came or was refused (a newer version, a lost line, any caller that is
 * not the browser), the request said «applied» on an order nobody changed — and the queue's «بانتظار التطبيق» tab showed
 * «القرار: طُبِّق مباشرةً» on a request that was waiting.
 *
 * So the raising door writes the SAME sentence with an «approved, waiting» head (`awaitingNote`), and the door that carries
 * it out turns it back into the sentence it always was, in the same write that stamps `appliedAt` (`noteOnApply`). What
 * is applied, who decided, when, and the status are untouched; after a successful carry-out the row reads exactly as
 * before. A note that is not one of these (a supervisor's own words) is never rewritten.
 */

/** The head of the note once the request has been carried out — the sentence the raising door always wrote. */
export const SELF_APPLIED_HEAD = 'طُبِّق مباشرةً — ';
/** The head while the approval waits for its carry-out (the plan's «وافق — ينتظر التطبيق»). */
export const SELF_AWAITING_HEAD = 'وافق رافعُه — ينتظر التطبيق: ';

/** The note the raising door writes for a request it approved on the spot: the applied sentence, said as waiting. */
export function awaitingNote(appliedNote: string): string {
  return appliedNote.startsWith(SELF_APPLIED_HEAD) ? SELF_AWAITING_HEAD + appliedNote.slice(SELF_APPLIED_HEAD.length) : appliedNote;
}

/** The applied sentence an awaiting note stands for, or null when the note is not one (nothing to rewrite). */
export function appliedNoteOf(note: string | null | undefined): string | null {
  if (!note || !note.startsWith(SELF_AWAITING_HEAD)) return null;
  return SELF_APPLIED_HEAD + note.slice(SELF_AWAITING_HEAD.length);
}

/**
 * What a carry-out adds to the write that stamps `appliedAt`: the applied sentence when the note was waiting, and nothing
 * at all otherwise — so every other request is stamped exactly as it was.
 */
export function noteOnApply(note: string | null | undefined): { decisionNote: string } | Record<string, never> {
  const applied = appliedNoteOf(note);
  return applied ? { decisionNote: applied } : {};
}
