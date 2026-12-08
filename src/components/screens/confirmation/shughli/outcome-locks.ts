import { REGION_REQUIRED_MESSAGE } from '@/lib/confirmation-queue-messages';
import { CALL_PROOF_WORDS } from '@/lib/call-proof-words';
import { CALL_REQUIRED_MESSAGE } from '@/lib/call-gate-words';
import { rejectionNeedsConversation } from '@/lib/confirmation-workflow';

/**
 * «شغلي» — WHICH OUTCOME IS SHUT, AND IN WHICH WORDS. The same gates the desk and the order window already draw, gathered where the grouped buttons ask them;
 * nothing here is a rule of its own, and the server judges every press again.
 *
 *   · «تأكيد الطلب»: shut with no attempt on the order, then with no governorate (the card's two locks, in the card's order);
 *   · «تأجيل» · «متابعة»: shut with no attempt (both are `schedule_follow_up`);
 *   · «العميل رفض»: open, and each reason that needs a word with the customer is shut with no attempt (the reject dialog's rule);
 *   · «لا يرد» · «مشغول» · «مغلق»: shut by the call proof, in the server's words (the card's lock); a paired phone's reading, with the press on record, opens them at once;
 *   · «رقم خاطئ»: shut only while the proof is on and no «اتصال» press is on record (the order window's rule — no wait);
 *   · «العميل أجاب»: shut with no attempt, as the outcomes beside it are;
 *   · the call-before-decision rule (2026-12-08): with `callLogged === false` the yes is shut with the door's own sentence, and so is each reason that needs a word with the customer — the
 *     panel under them carries the log buttons that open them.
 */
export interface OutcomeAsk {
  attempts: number;
  /** Null/'' = the order has no governorate; undefined = the answer did not say, and the door decides. */
  regionId?: string | null;
  /** The call proof of this order, as the desk heard it from the server: the sentence that shuts «لا يرد», and whether it is only the wait. */
  proof: { text: string | null; wait: boolean };
  contactFirstText: string;
  /** PX9: a paired phone's reading of the call just placed has arrived — it opens «ما ردّ» before the countdown ends (the server judges the same reading again). */
  helperReading?: boolean;
  /** The server's sentence when a piece has no size/colour chosen: the yes stays shut until it is gone (2026-12-07). */
  variantRequired?: string | null;
  /** The server's answer to «has SHE logged a contact since her claim?». Only `false` shuts anything; undefined = the door decides. */
  callLogged?: boolean;
}

export interface OutcomeLocks {
  confirm: string | null;
  /** The sentence beside the shut yes when it is the pieces that shut it. */
  variantRequired: string | null;
  /** True when the yes and the talk-reasons are shut by the call-before-decision rule (the panel with the log buttons is drawn). */
  callRequired: boolean;
  schedule: string | null;
  noAnswer: string | null;
  wrongNumber: string | null;
  answered: string | null;
  rejectReason: (reason: string) => boolean;
}

export function outcomeLocks(ask: OutcomeAsk): OutcomeLocks {
  const untried = ask.attempts === 0;
  const noRegion = ask.regionId === null || (typeof ask.regionId === 'string' && ask.regionId.trim() === '');
  const first = untried ? ask.contactFirstText : null;
  const callRequired = ask.callLogged === false;
  return {
    confirm: first ?? (callRequired ? CALL_REQUIRED_MESSAGE : null) ?? (noRegion ? REGION_REQUIRED_MESSAGE : (ask.variantRequired ?? null)),
    variantRequired: ask.variantRequired ?? null,
    callRequired,
    schedule: first,
    noAnswer: ask.helperReading && ask.proof.wait ? null : ask.proof.text,
    wrongNumber: ask.proof.text !== null && !ask.proof.wait ? CALL_PROOF_WORDS.noOpened : null,
    answered: first,
    rejectReason: (reason) => (untried || callRequired) && rejectionNeedsConversation(reason),
  };
}
