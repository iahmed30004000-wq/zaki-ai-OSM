/**
 * THE DOORS THAT HAND AN ORDER TO AN AGENT — the ledger of P0 (the audit of 5/12).
 *
 * One gate: the «اسحب» button, through the guard (the rules editor, mode RULES). Every code path that WRITES `claimedById` to a user is either:
 *   · GUARD     — the pull itself (the claim inside `pullNextOrder`, picked by the engine);
 *   · VETO      — an exception the owner allows outside the cycle and that is declared here: the customer already on the line, the same
 *                 customer's twin following the pull, a manager's explicit transfer/claim/take-over, the typist's own entry;
 *   · OWN_MODE  — another mode that is mutually exclusive with the editor (MANUAL, AI), untouched by the editor;
 *   · WINBACK   — the win-back hand-out to a private list: stopped (its switches are OFF) until the owner says; P3 moves it under breaker rules.
 *
 * The manual mode's door (`manual/manual-door.ts`) writes no claim of its own: it deals through `pullNextOrder` and the transfer door above.
 * A new writer in a file not named here fails `guard-doors.test.ts`: it must go through the guard, or be declared here with its class and reason.
 */
export type DoorClass = 'GUARD' | 'VETO' | 'OWN_MODE' | 'WINBACK';

export const GUARD_DOORS: Readonly<Record<string, { kind: DoorClass; reasonAr: string }>> = {
  'src/lib/confirmation-queue.ts': { kind: 'GUARD', reasonAr: 'الاسحب: الحجز جوّا pullNextOrder، والاختيار من المحرك (وتوأم نفس الزبون بيلحق السحبة)' },
  'src/app/api/orders/[id]/claim/route.ts': { kind: 'VETO', reasonAr: 'مدير/مشرفة بتاخد بالرقم (الموظفة المربوطة ممنوعة: استعملي اسحب)' },
  'src/app/api/orders/[id]/transfer/route.ts': { kind: 'VETO', reasonAr: 'تحويل صريح من مدير أو من اللي ماسكة الطلب لزميلة' },
  'src/lib/order-locks.ts': { kind: 'VETO', reasonAr: 'الحجز الذرّي لباب claim اللي فوق' },
  'src/lib/customer-on-the-line.ts': { kind: 'VETO', reasonAr: 'الزبون على الخط: الطلب بيروح للموظفة اللي معه' },
  'src/app/api/orders/route.ts': { kind: 'VETO', reasonAr: 'الإدخال السريع: اللي كتبت الطلب بتمسكه' },
  'src/app/api/orders/ai-intake/route.ts': { kind: 'VETO', reasonAr: 'إدخال الذكاء: اللي لصقت النص بتمسك الطلب' },
  'src/lib/confirmation-center/ai-apply.ts': { kind: 'OWN_MODE', reasonAr: 'وضع AI: تطبيق المشرفة لاقتراحات التوزيع (وضع منفصل عن المحرر)' },
  'src/lib/winback-private-list.ts': { kind: 'WINBACK', reasonAr: 'قائمة الاسترجاع الخاصة: مطفية لحد ما يقول المالك، والمرحلة 3 بتنقلها لقواعد قواطع' },
};
