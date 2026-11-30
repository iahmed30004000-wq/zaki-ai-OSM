import { REGION_REQUIRED_MESSAGE } from '@/lib/confirmation-queue-messages';
import { CALL_PROOF_WORDS } from '@/lib/call-proof-words';
import { rejectionNeedsConversation } from '@/lib/confirmation-workflow';

/**
 * «شغلي» — WHICH OUTCOME IS SHUT, AND IN WHICH WORDS. The same gates the desk and the order window already draw, gathered where the grouped buttons ask them;
 * nothing here is a rule of its own, and the server judges every press again.
 *
 *   · «تأكيد الطلب»: shut with no attempt on the order, then with no governorate (the card's two locks, in the card's order);
 *   · «تأجيل» · «متابعة»: shut with no attempt (both are `schedule_follow_up`);
 *   · «العميل رفض»: open, and each reason that needs a word with the customer is shut with no attempt (the reject dialog's rule);
 *   · «لا يرد» · «مشغول» · «مغلق»: shut by the call proof, in the server's words (the card's lock);
 *   · «رقم خاطئ»: shut only while the proof is on and no «اتصال» press is on record (the order window's rule — no wait);
 *   · «العميل أجاب»: shut with no attempt, as the outcomes beside it are.
 */
export interface OutcomeAsk {
  attempts: number;
  /** Null/'' = the order has no governorate; undefined = the answer did not say, and the door decides. */
  regionId?: string | null;
  /** The call proof of this order, as the desk heard it from the server: the sentence that shuts «لا يرد», and whether it is only the wait. */
  proof: { text: string | null; wait: boolean };
  contactFirstText: string;
}

export interface OutcomeLocks {
  confirm: string | null;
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
  return {
    confirm: first ?? (noRegion ? REGION_REQUIRED_MESSAGE : null),
    schedule: first,
    noAnswer: ask.proof.text,
    wrongNumber: ask.proof.text !== null && !ask.proof.wait ? CALL_PROOF_WORDS.noOpened : null,
    answered: first,
    rejectReason: (reason) => untried && rejectionNeedsConversation(reason),
  };
}
