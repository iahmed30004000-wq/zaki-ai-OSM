import React from 'react';

/**
 * «الإرجاع في هذه المدة» — WHAT THE RATE COUNTS, BESIDE THE STRICTER ONE (26/12).
 *
 * The board's rate counts a return REQUEST from the moment the customer refuses (the outbound fee is spent and the return fee is owed — `cod-vitals.ts`).
 * The courier's own statements show a lower rate: they cover only the periods that were uploaded and count only the parcels that came back. So the
 * line says how many of «returned» are only requests, the rate of the ones that ARE back, and which of the two is the closer to the company's figure.
 * The company's own definition is NOT in this code: what it says about it is hedged («غالباً»), never stated as fact.
 * Nothing is computed here: the server sent every number.
 */
export function ReturnRateNote({ returned, requested, receivedRate }: { returned: number; requested: number; receivedRate: number | null | undefined }) {
  return (
    <p className="basis-full text-note text-[var(--sys-muted-foreground)] tabular-nums" data-testid="return-rate-definitions">
      بيحسب طلب الإرجاع من لحظة رفض الزبون: {requested} من الـ{returned} لسا ما وصلوا للمستودع.
      {receivedRate !== null && receivedRate !== undefined && <> اللي رجع فعلاً بس: {receivedRate}%.</>}{' '}
      كشوف شركة الشحن بتعطي نسبة أقل — غالباً لأنها بتغطّي بس الفترات اللي انرفعت كشوفها وبتحسب الراجع بس (تعريف الشركة ما إلنا طريق نتأكد منه من هون). الأقرب للمقارنة نسبة «اللي رجع فعلاً».
    </p>
  );
}
