/**
 * THE WORDS OF THE CALL-BEFORE-DECISION RULE (`call-before-decision.ts`) — in a file with no import, so the server's refusal and the screens' buttons read ONE sentence and a
 * screen's bundle never pulls the guard (and with it the database client).
 */
export const CALL_REQUIRED_CODE = 'CALL_REQUIRED';

/** What the door answers and the screens print when a yes or a no comes with no logged contact of hers since her claim. */
export const CALL_REQUIRED_MESSAGE = 'سجّلي المكالمة أول: ما بتقدري تأكّدي أو ترفضي الطلب قبل ما تسجّلي اتصالك فيه. اضغطي «العميل أجاب» أو «لا يرد» أو «تواصلت عالواتساب».';

/** The log buttons the refusal points at: a call that was answered, a call that was not, and a WhatsApp contact. */
export const CALL_REQUIRED_LOG_ACTIONS = ['ANSWERED', 'NO_ANSWER', 'WHATSAPP'] as const;

/** «تواصلت عالواتساب» — the button that logs `WHATSAPP · MESSAGE_SENT` (a contact made from her own WhatsApp). */
export const WHATSAPP_LOGGED_LABEL = 'تواصلت عالواتساب';
export const WHATSAPP_LOGGED_DONE = 'انسجّل تواصلك عالواتساب';
export const ANSWERED_LOGGED_LABEL = 'العميل أجاب';
export const ANSWERED_LOGGED_DONE = 'انسجّلت المكالمة';
