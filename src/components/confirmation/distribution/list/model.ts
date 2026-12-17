/**
 * قائمة الطلبات في شاشة «التوزيع» — الأسماء والأشكال المشتركة بين الـAPI والشاشة.
 *
 * ملف نقي: لا قاعدة بيانات ولا React، حتى تقدر الشاشة (متصفح) والـAPI (سيرفر) يقرؤوه بنفس الكلمات.
 * الكلمات العربية هنا هي الوحيدة؛ لا أحد يعيد كتابتها.
 */

/** شرائح الحالة — بنفس ترتيب شاشة المعاينة. «ALL» = كل ما ضمن النطاق. */
export const BUCKETS = ['ALL', 'NEW', 'NO_ANSWER', 'POSTPONED', 'RETURN', 'ISSUE', 'CONFIRMED', 'CANCELLED'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const BUCKET_AR: Record<Bucket, string> = {
  ALL: 'الكل',
  NEW: 'جديد',
  NO_ANSWER: 'لا رد',
  POSTPONED: 'مؤجل',
  RETURN: 'استرجاع',
  ISSUE: 'رقم غلط',
  CONFIRMED: 'مؤكد',
  CANCELLED: 'ملغي نهائي',
};

/** الفلاتر الذكية — كل واحد بعدّاد حي. */
export const SMART_FILTERS = ['NEEDS_ME', 'FORCED_NOW', 'LAST_ATTEMPT', 'WITH_AGENTS', 'IN_QUEUE', 'MANUAL'] as const;
export type SmartFilter = (typeof SMART_FILTERS)[number];

export const SMART_AR: Record<SmartFilter, string> = {
  NEEDS_ME: 'بدها تدخّل',
  FORCED_NOW: 'إجباري هالساعة',
  LAST_ATTEMPT: 'آخر محاولة',
  WITH_AGENTS: 'بإيد البنات',
  IN_QUEUE: 'بالطابور',
  MANUAL: 'تعديل يدوي',
};

/**
 * العدّادات السبعة فوق القائمة (الجزء 6) — كل واحد بلمسة بيفلتر القائمة. الأربعة الأولى والخامس والسادس مفصولة عن بعض (طلب بعدّاد وحد)؛
 * «بإيد البنات» عبر المراحل (طلب مفتوح عند موظفة) فبيتقاطع مع غيره، وبيتحسب لحاله.
 *   جديد = جديد بلا استرجاع ولا مرتجع · لا رد · مؤجل حان (موعده وصل أو ما إلو موعد) · مؤجل لاحقاً (موعده لسا)
 *   استرجاع = على قائمة استرجاع · مرتجع = بديل طلب رجع من شركة الشحن · بإيد البنات
 */
export const STAGES = ['NEW', 'NO_ANSWER', 'DEFERRED_DUE', 'DEFERRED_LATER', 'WINBACK', 'RETURNED', 'WITH_AGENTS'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_AR: Record<Stage, string> = {
  NEW: 'جديد',
  NO_ANSWER: 'لا رد',
  DEFERRED_DUE: 'مؤجل حان',
  DEFERRED_LATER: 'مؤجل لاحقاً',
  WINBACK: 'استرجاع',
  RETURNED: 'مرتجع',
  WITH_AGENTS: 'بإيد البنات',
};

export const isStage = (v: unknown): v is Stage => typeof v === 'string' && (STAGES as readonly string[]).includes(v);

export const isBucket = (v: unknown): v is Bucket => typeof v === 'string' && (BUCKETS as readonly string[]).includes(v);
export const isSmart = (v: unknown): v is SmartFilter => typeof v === 'string' && (SMART_FILTERS as readonly string[]).includes(v);

/** الخطوة الجاية للطلب، كبيانات — الشاشة هي اللي بتحكيها بالعربي (`nextStepAr`). */
export type NextStep =
  | { kind: 'QUEUE' }
  | { kind: 'WITH_AGENT' }
  | { kind: 'NO_ANSWER'; attempt: number; of: number; at: string | null }
  | { kind: 'POSTPONED'; at: string | null }
  | { kind: 'ISSUE' }
  | { kind: 'RETURN' }
  | { kind: 'DONE' };

export interface DistributionOrderRow {
  id: string;
  orderNumber: string;
  bucket: Exclude<Bucket, 'ALL'>;
  product: { id: string; name: string } | null;
  offerName: string | null;
  /** صاحبة الطلب الآن — null = بالطابور. */
  holder: { id: string; name: string } | null;
  /** محاولات الاتصال المسجّلة. */
  attempts: number;
  /** الحد الأعلى للمحاولات حسب الخطة المحفوظة (أو قاعدة اليوم). */
  attemptsMax: number;
  next: NextStep;
  /** تحويل/تجاوز يدوي مسجّل على الطلب. */
  manual: boolean;
  /** بنطاق ساعة إجبارية شغّالة هلّق. */
  forcedNow: boolean;
  lastAttempt: boolean;
  createdAt: string;
}

export interface DistributionOptions {
  /** المنتجات الفعّالة فقط — الموقوفة (INACTIVE) ما بتظهر أبدًا. */
  products: { id: string; name: string }[];
  sources: string[];
  regions: { id: string; name: string }[];
  couriers: { id: string; name: string }[];
}

export interface DistributionOrdersResponse {
  orders: DistributionOrderRow[];
  counts: Record<Bucket, number>;
  smartCounts: Record<SmartFilter, number>;
  /** العدّادات السبعة فوق القائمة — من نفس الفلاتر بدون الشريحة والعدّاد المختار، فالرقم هو اللي بتعرضه اللمسة. */
  stageCounts?: Record<Stage, number>;
  /** Absent on the quiet refresh (`fresh=1`): the screen keeps the options it has. */
  options?: DistributionOptions;
  pagination: { total: number; page: number; limit: number; totalPages: number };
}

/** ما الشاشة تمسكه من فلاتر، وكيف يتحوّل لـ query string (نفس لغة /orders + اثنين جداد). */
export interface ListFilters {
  q: string;
  bucket: Bucket;
  smart: SmartFilter | '';
  /** العدّاد المختار فوق القائمة ('' = بلا). */
  stage: Stage | '';
  productId: string;
  source: string;
  regionId: string;
  courierId: string;
  from: string;
  to: string;
}

export const EMPTY_LIST_FILTERS: ListFilters = {
  q: '',
  bucket: 'ALL',
  smart: '',
  stage: '',
  productId: 'all',
  source: 'all',
  regionId: 'all',
  courierId: 'all',
  from: '',
  to: '',
};

const UNSET = new Set(['', 'all']);

/** كم فلتر مفعّل داخل زر «فلاتر» (البحث والشرائح برّا الزر ما بتنعدّ). */
export function activeFilterCount(f: ListFilters): number {
  return [f.productId, f.source, f.regionId, f.courierId, f.from, f.to].filter((v) => !UNSET.has(v)).length + (f.smart ? 1 : 0);
}

/** في أي فلتر مفعّل (حتى البحث والشريحة) — لزر «مسح الفلاتر». */
export function anyFilter(f: ListFilters): boolean {
  return activeFilterCount(f) > 0 || f.q.trim() !== '' || f.bucket !== 'ALL' || f.stage !== '';
}

export function filtersToQuery(f: Partial<ListFilters>, extra: { agentId?: string; page?: number; limit?: number } = {}): string {
  const p = new URLSearchParams();
  const set = (k: string, v: string | undefined) => {
    const t = (v ?? '').trim();
    if (!UNSET.has(t)) p.set(k, t);
  };
  set('q', f.q);
  if (f.bucket && f.bucket !== 'ALL') p.set('bucket', f.bucket);
  if (f.smart) p.set('smart', f.smart);
  if (f.stage) p.set('stage', f.stage);
  set('productId', f.productId);
  set('source', f.source);
  set('regionId', f.regionId);
  set('courierId', f.courierId);
  set('from', f.from);
  set('to', f.to);
  set('agentId', extra.agentId);
  if (extra.page && extra.page > 1) p.set('page', String(extra.page));
  if (extra.limit) p.set('limit', String(extra.limit));
  return p.toString();
}

export function filtersFromQuery(query: string): ListFilters {
  const p = new URLSearchParams(query.replace(/^\?/, ''));
  const bucket = p.get('bucket');
  const smart = p.get('smart');
  const stage = p.get('stage');
  const pick = (k: string, fallback: string) => (p.get(k) ?? '').trim() || fallback;
  return {
    q: pick('q', ''),
    bucket: isBucket(bucket) ? bucket : 'ALL',
    smart: isSmart(smart) ? smart : '',
    stage: isStage(stage) ? stage : '',
    productId: pick('productId', 'all'),
    source: pick('source', 'all'),
    regionId: pick('regionId', 'all'),
    courierId: pick('courierId', 'all'),
    from: pick('from', ''),
    to: pick('to', ''),
  };
}

const clock = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** السطر الثاني من الصف: الخطوة الجاية بالعربي. */
export function nextStepAr(row: Pick<DistributionOrderRow, 'next' | 'holder'>): string {
  const who = row.holder ? ` · عند ${row.holder.name}` : '';
  const n = row.next;
  switch (n.kind) {
    case 'QUEUE':
      return 'بالطابور — ينتظر السحب';
    case 'WITH_AGENT':
      return `قيد الشغل${who}`;
    case 'NO_ANSWER':
      return `محاولة ${n.attempt} من ${n.of}${n.at ? ` · بساعة لا رد (${clock(n.at)})` : ''}${who}`;
    case 'POSTPONED':
      return `مؤجل${n.at ? ` لـ ${clock(n.at)}` : ''}${who}`;
    case 'ISSUE':
      return 'بانتظار تصحيح البيانات';
    case 'RETURN':
      return `قائمة استرجاع${who}`;
    case 'DONE':
      return 'انتهى';
  }
}
