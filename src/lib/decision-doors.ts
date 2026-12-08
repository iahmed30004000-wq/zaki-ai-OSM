/**
 * THE DOORS THAT DECIDE AN ORDER «مؤكَّد» OR «مرفوض» — the ledger of the owner's «call logging» rule (2026-12-08, C1).
 *
 * A person decides only after she logged a contact on the order since her claim (`call-before-decision.ts`). That is true only if EVERY writer of a confirmation or a rejection
 * either asks the guard or is declared here with the reason it need not. Every file in `src` that writes `confirmationStatus: 'CONFIRMED' | 'REJECTED'` (or `confirmedAt`) in a
 * `data` block, or ends an order as REJECTED through `endOrder`, must be named here; `decision-doors.test.ts` fails on a new one — it goes through the guard, or is declared.
 *
 *   · HUMAN_GATED  — a session's door: it calls `assertCallLoggedBeforeDecision` (the test reads the file for the call).
 *   · AUTOMATION   — a bot or a system writer: it never comes through a session, it writes under the company's bookkeeping account in its own library (the landing chat, the WhatsApp
 *                    order bot, the duplicates rule, the abandoned-cart stand-down, the API v1 amend). The owner: «bots confirm without calls, and that is legitimate».
 *   · NOT_A_DECISION — an order is BORN confirmed (a replacement made on purpose, a history import): nobody was asked a yes. (`endOrder`, the helper that carries an ending out, is not a door:
 *     whoever calls it to reject an order is named below.)
 */
export type DecisionDoorClass = 'HUMAN_GATED' | 'AUTOMATION' | 'NOT_A_DECISION';

export const DECISION_DOORS: Readonly<Record<string, { kind: DecisionDoorClass; reasonAr: string }>> = {
  'src/app/api/orders/[id]/confirmation/route.ts': { kind: 'HUMAN_GATED', reasonAr: 'باب التأكيد: كل شاشة (طلباتي، شغلي، كرت الاسترجاع، نافذة الطلب، الطلب الجديد) بتوصل لهون' },
  'src/app/api/orders/[id]/route.ts': { kind: 'HUMAN_GATED', reasonAr: 'تجاوز المشرف المسجّل (orders.unlock + سبب مكتوب) بيوصل لنفس القرارين' },
  'src/lib/v1/landing-chat.ts': { kind: 'AUTOMATION', reasonAr: 'مساعد صفحة الهبوط: بوت، بيأكّد ويرفض بكلام الزبون وبحساب النظام' },
  'src/lib/v1/order-amend.ts': { kind: 'AUTOMATION', reasonAr: 'تعديل API v1 بتوكن نظام: رفض الطلب بطلب من النظام الخارجي' },
  'src/lib/whatsapp/bot/order-door.ts': { kind: 'AUTOMATION', reasonAr: 'بوت الواتساب: بيأكّد بـ «نعم» الزبون الواضحة' },
  'src/lib/cart-order-stand-down.ts': { kind: 'AUTOMATION', reasonAr: 'السلة المهجورة: النظام بيرفض الطلب المكرر لما الزبون يطلب لحاله' },
  'src/lib/confirmation-center/rules-engine/duplicates/carry-out.ts': { kind: 'AUTOMATION', reasonAr: 'قاعدة المكرر: النظام بيلغي المكرر بحساب النظام، مو برفض موظفة' },
  'src/lib/order-migration.ts': { kind: 'NOT_A_DECISION', reasonAr: 'استيراد تاريخ من نظام قديم: الطلب بينولد مؤكَّد مو بقرار موظفة' },
  'src/lib/replacement-order.ts': { kind: 'NOT_A_DECISION', reasonAr: 'طلب بدل مقصود: بينولد مؤكَّد، مو قرار على طلب مفتوح' },
};
