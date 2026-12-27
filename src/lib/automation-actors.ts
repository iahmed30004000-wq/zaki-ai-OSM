import { DUPLICATE_CANCEL_MARK } from './duplicate-cancel';

/**
 * THE NAMES THE AUTOMATIC WRITERS SIGN WITH — the one place the code already keeps «who is a bot».
 *
 * The bots and the system's own writers (the landing chat, the WhatsApp order bot, the abandoned-cart stand-down, the API v1 amend, the duplicates rule) never come through a
 * session: each writes under the company's bookkeeping account (`bookkeepingActor` — the company's administrator, the status log and the attempt line need a user) and puts
 * its OWN NAME at the head of the line's note. So «a bot's line» is a line whose note starts with one of these names — never an account, and never a hard-coded person.
 * The scorecard reads this to show the bots in a section of their own (`agent-scorecard.ts`); `decision-doors.ts` declares the same writers as `AUTOMATION` so the call rule
 * (`call-before-decision.ts`) never binds them.
 *
 * The names are DEFINED here and re-exported by the modules that always exported them, so nothing that imports them moves.
 */
export const CHAT_ACTOR_AR = 'مساعد الطلبات الآلي (صفحة الهبوط)';
export const BOT_ACTOR_AR = 'مساعد واتساب الآلي';
export const CART_SYSTEM_ACTOR_AR = 'النظام (سلة مهجورة)';
/** «التسليم التلقائي» (`auto-delivery.ts`): the sweep records a delivery the company said «تم التوصيل» about, signed with this. */
export const AUTO_DELIVERY_NOTE_AR = 'تسليم تلقائي من شركة الشحن';
/** «مرتجع تلقائي» (item أ): the sweep's name on a return the company's «راجع» recorded. */
export const AUTO_RETURN_NOTE_AR = 'مرتجع تلقائي من شركة الشحن';
/** The API v1 amend names a system that calls it (`order-amend.ts`): «<system> (المحادثة): …» — one shape for every system. */
export const SYSTEM_CHAT_NOTE = /^(.{1,60}?) \(المحادثة\):/;

/** Every name an automatic writer signs a decision's note with (a note starting with one of them is a bot's). */
export const AUTOMATION_MARKS: readonly string[] = [CHAT_ACTOR_AR, BOT_ACTOR_AR, CART_SYSTEM_ACTOR_AR, AUTO_DELIVERY_NOTE_AR, AUTO_RETURN_NOTE_AR, DUPLICATE_CANCEL_MARK.replace(/ — $/, '')];

/** The name an automatic writer signed this note with, or null for a person's line. */
export function automationLabelOf(note: string | null | undefined): string | null {
  if (!note) return null;
  for (const mark of AUTOMATION_MARKS) if (note.startsWith(mark)) return mark;
  const m = SYSTEM_CHAT_NOTE.exec(note);
  return m ? `${m[1]} (المحادثة)` : null;
}
