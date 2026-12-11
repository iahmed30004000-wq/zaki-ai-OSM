import type { Difference, Finding, NoteCode, Plan, ProblemCode } from './backfill';

/** The words the two scripts print (Arabic, plain). Pure, so the wording is tested. */
export const PROBLEM_AR: Record<ProblemCode, string> = {
  STORE_NOT_PLACED: 'المتجر لسا مش موزّع على المخازن',
  PRODUCT_NOT_LINKED: 'منتج عليه بضاعة أو طلبات وما إلو ربط بـ«الإدارة العامة»',
  VARIANT_NOT_LINKED: 'خيار (مقاس/لون) عليه بضاعة أو طلبات وما إلو ربط',
  UNPLACED_STOCK_NO_HOME: 'بضاعة «بلا مكان» والمتجر ما إلو مخزن للبضاعة القديمة',
  UNSOURCED_HOLD_NO_HOME: 'طلبات محجوزة بلا مخزن والمتجر ما إلو مخزن للبضاعة القديمة',
  VARIANT_HOLD_UNASSIGNED: 'طلبات محجوزة على منتج بخيارات بدون ما تتحدد الخيارات',
  HOLD_MISMATCH: 'المحجوز بالحساب ما بيطابق شاشة المخازن',
  NEGATIVE_TOTAL: 'على الرف أقل من المطلوب بسندات منتظرة',
  VARIANT_TOTAL_DIFFERS: 'مجموع الخيارات غير عدد المنتج على الرف — صحّح الجرد قبل النسخ',
};
export const NOTE_AR: Record<NoteCode, string> = {
  IN_TRANSIT_NOT_COUNTED: 'وحدات بالطريق بين مخزنين — ما انحسبت (بتنحسب بوصولها)',
  PENDING_CARVED_OUT: 'وحدات مطلوبة بإخراج أو نقل منتظر — انخصمت من المتاح',
  VARIANT_PENDING_IGNORED: 'سندات منتظرة على منتج بخيارات — ما انخصمت من الخيارات',
  UNSOURCED_HOLD_TO_HOME: 'طلبات محجوزة بلا مخزن انحسبت على مخزن البضاعة القديمة',
  TEST_STORE_LEFT_OUT: 'متجر تجريبي — ما إلو عدّاد',
};

export function describeFinding<C extends string>(f: Finding<C>, words: Record<C, string>): string {
  const bits = [words[f.code], `المتجر ${f.storeId}`];
  if (f.productId) bits.push(`المنتج ${f.productId}`);
  if (f.variantId) bits.push(`الخيار ${f.variantId}`);
  if (f.warehouseId) bits.push(`المخزن ${f.warehouseId}`);
  if (f.units !== undefined) bits.push(`${f.units} وحدة`);
  if (f.detail) bits.push(f.detail);
  return bits.join(' · ');
}

export function describePlan(plan: Plan): string[] {
  const lines: string[] = [];
  const total = plan.rows.reduce((a, r) => ({ a: a.a + r.available, r: a.r + r.reserved, s: a.s + r.shipped }), { a: 0, r: 0, s: 0 });
  lines.push(`${plan.rows.length} صف عدّاد · متاح ${total.a} · محجوز ${total.r} · مشحون ${total.s}`);
  const counts = new Map<string, number>();
  for (const n of plan.notes) counts.set(n.code, (counts.get(n.code) ?? 0) + 1);
  for (const [code, n] of counts) lines.push(`ملاحظة: ${NOTE_AR[code as NoteCode]} (${n})`);
  for (const p of plan.problems) lines.push(`مشكلة: ${describeFinding(p, PROBLEM_AR)}`);
  return lines;
}

export function describeDifference(d: Difference): string {
  const fig = (x?: { available: number; reserved: number; shipped: number }) => (x ? `متاح ${x.available} · محجوز ${x.reserved} · مشحون ${x.shipped}` : '—');
  const kind = d.kind === 'MISSING' ? 'ناقص' : d.kind === 'UNEXPECTED' ? 'زيادة' : 'فرق';
  return `${kind}: المخزن ${d.warehouseId} · الصنف ${d.itemKey}${d.variantKey ? ` · الخيار ${d.variantKey}` : ''} — الحساب (${fig(d.plan)}) والعدّاد (${fig(d.counter)})`;
}
