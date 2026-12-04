import { bucketByKey } from '../registry';
import type { DryBucket } from './world';

/** What the method cannot see — said in words with every result (A0c: the limits of a method are stated, not hidden). */
export const LIMITS_AR: readonly string[] = [
  'تقريب: بنعيد توزيع طلبات أمس على نفس لحظات السحب اللي صارت فعلاً — كل سحبة بنفترض إنها صارت بنفس الوقت، بس الطلب اللي بتاخده الموظفة ممكن يتغيّر.',
  'بنفترض إنه كل سحبة صارت وإيد الموظفة فاضية، فحد اليد وإرجاع الـ20 دقيقة وسرعة السحب ما بيتطبّقوا هون.',
  'بنشوف بس الطلبات اللي انعملت أمس أو انسحبت أمس. طلب مؤجّل أو «لا رد» استحق أمس وما حدا سحبه ما بيظهر.',
  'سحبات «الاسترجاع» ما بتنحسب هون: التجربة بس على «الجديد» و«المؤجّل المستحق» و«لا رد المستحق».',
  'وقت الانتظار من لحظة ما صار الطلب جاهز للسحب لحد ما انسحب، والطلب اللي ما انسحب انحسب لآخر اليوم.',
];

export const SMALL_SAMPLE_ORDERS = 30;
export const SMALL_SAMPLE_AR = 'عيّنة صغيرة: أمس كان في أقل من 30 طلب، فالأرقام تقريبية وما بتدل على نمط ثابت.';
export const TRUNCATED_AR = (cut: { orders: boolean; pulls: boolean }): string =>
  `القراءة وقفت عند الحد الأقصى${cut.orders ? ' (في طلبات زيادة ما انقرت)' : ''}${cut.pulls ? ' (في سحبات زيادة ما انقرت)' : ''} — النتيجة عن جزء من أمس.`;
export const TIMEOUT_AR = 'التجربة أخدت وقت أطول من المسموح — جرّب بعد شوي أو بسّط القواعد.';
export const NOTHING_TO_COMPARE_AR = 'ما في فرق بين القواعد الحالية والمعدّلة على طلبات أمس.';
export const EMPTY_DAY_AR = 'أمس ما كان في طلبات ولا سحبات نقدر نجرّب عليها.';

export const bucketAr = (b: DryBucket): string => bucketByKey(b)?.labelAr ?? b;

export interface Headline {
  kind: 'AGENT_BUCKET' | 'MEDIAN_WAIT' | 'COVERAGE';
  /** Only for `AGENT_BUCKET`. */
  agentId?: string;
  bucket?: DryBucket;
  /** The document in force / the document as edited. */
  a: number;
  b: number;
}

/** One headline in a sentence; `nameOf` gives the girl her label (a name only when the viewer may read names). */
export function headlineAr(h: Headline, nameOf: (agentId: string) => string): string {
  switch (h.kind) {
    case 'AGENT_BUCKET':
      return `${nameOf(h.agentId ?? '')} كانت رح تسحب ${h.b} من «${bucketAr(h.bucket as DryBucket)}» بدل ${h.a}`;
    case 'MEDIAN_WAIT':
      return `الانتظار الوسيط من ${h.a} دقيقة لـ${h.b}`;
    case 'COVERAGE':
      return `ما حدا غطّى «${bucketAr(h.bucket as DryBucket)}» ${h.a} ساعة بالقواعد الحالية، و${h.b} بالمعدّلة`;
  }
}
