/**
 * WHAT TO SAY WHEN A READ DOOR DOES NOT ANSWER (RE3b) — in Jordanian Arabic, one sentence per kind. A technical word never reaches the screen: the server's own Arabic sentence
 * wins when it sent one, and anything else falls back to ours.
 */
export type FailureKind = 'NO_PERMISSION' | 'EDITOR_OFF' | 'UNREADABLE' | 'TOO_MANY' | 'NO_STORE' | 'BAD_ANSWER' | 'FAILED' | 'OFFLINE';

export interface Failure {
  kind: FailureKind;
  /** The sentence for the screen. */
  messageAr: string;
  /** The HTTP status; `null` when there was none (offline). */
  status: number | null;
  /** The door's own code (`EDITOR_OFF`, `ENGINE_UNREADABLE`, `RATE_LIMITED`…), when it sent one. */
  code: string | null;
}

export const FAILURE_WORDS: Readonly<Record<FailureKind, string>> = {
  NO_PERMISSION: 'ما عندك صلاحية تشوف قواعد التأكيد. اطلبها من المدير.',
  EDITOR_OFF: 'المحرر الجديد مش مفعّل لهالمتجر.',
  UNREADABLE: 'قواعد هالمتجر المحفوظة مش مفهومة لهالنسخة من النظام، فما بنعرضها ولا بنكتب فوقها. راجع المبرمج.',
  TOO_MANY: 'طلبات كتير ورا بعض — استنّى دقيقة وجرّب.',
  NO_STORE: 'اختار متجر من فوق أول.',
  BAD_ANSWER: 'الجواب اللي إجانا مش بالشكل المتوقع. جرّب كمان مرة.',
  FAILED: 'صار خلل وإحنا بنجيب القواعد. جرّب كمان مرة.',
  OFFLINE: 'ما قدرنا نوصل للنظام. تأكد من النت وجرّب كمان مرة.',
};

const HAS_ARABIC = /[؀-ۿ]/;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function kindOf(status: number, code: string | null): FailureKind {
  if (code === 'EDITOR_OFF') return 'EDITOR_OFF';
  if (code === 'ENGINE_UNREADABLE' || code === 'CENTER_UNREADABLE') return 'UNREADABLE';
  if (code === 'RATE_LIMITED' || status === 429) return 'TOO_MANY';
  if (code === 'STORE_REQUIRED' || code === 'CONTEXT_REQUIRED') return 'NO_STORE';
  if (status === 401 || status === 403) return 'NO_PERMISSION';
  return 'FAILED';
}

/** A door's refusal (its status and whatever body it sent) as a failure with its words. Pure. */
export function failureOf(status: number, body: unknown): Failure {
  const code = isObject(body) && typeof body.code === 'string' ? body.code : null;
  const kind = kindOf(status, code);
  const own = isObject(body) ? body.errorAr : undefined;
  const messageAr = typeof own === 'string' && HAS_ARABIC.test(own) ? own : FAILURE_WORDS[kind];
  return { kind, messageAr, status, code };
}

export const offlineFailure = (): Failure => ({ kind: 'OFFLINE', messageAr: FAILURE_WORDS.OFFLINE, status: null, code: null });
export const badAnswerFailure = (status: number): Failure => ({ kind: 'BAD_ANSWER', messageAr: FAILURE_WORDS.BAD_ANSWER, status, code: null });
