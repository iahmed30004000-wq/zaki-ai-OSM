import type { Condition, Limits, OrderingStack, Quota, Rule, Schedule, Selection, When } from '@/lib/confirmation-center/rules-engine/model';
import { everyWord, peersWord } from '@/lib/confirmation-center/rules-engine/materials-words';
import { DUPLICATE_VERDICT_AR, TRIGGER_AR, actionByKey, bucketByKey, eventByKey, fieldByKey, isRelativeDay, operatorByKey, relativeDaysBack, sortPieceByKey, type BucketKey } from '@/lib/confirmation-center/rules-engine/registry';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * `describeRule` — a rule as ONE Arabic sentence in the page's Jordanian voice (RE3b; pure). Used by the library cards and «القاعدة بالمختصر».
 *
 *   «{متى}: {مين} {شو}  · {الشروط} · {العدد} · {الترتيب} · مرة وحدة»
 *
 * Names are INJECTED (`Names`): a rule holds no person, so the sentence only knows who when the caller says — and nothing here knows a real name.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface Names {
  /** Display names of the employees who take the rule. */
  users?: readonly string[];
  /** Display names of the roles who take it. */
  roles?: readonly string[];
}

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
/** The short noun of each bucket inside a sentence. */
const NOUN: Record<BucketKey, string> = { NEW: 'جديد', DEFERRED_DUE: 'مؤجّل', NO_ANSWER_DUE: 'لا رد', WINBACK_NEW: 'استرجاع جديد', WINBACK_OLD: 'استرجاع قديم', RETURNS: 'مرتجع', ISSUES: 'مشاكل' };

/** «16:00» → «4», «14:30» → «2:30». */
export function clockOf(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}${m === 0 ? '' : `:${String(m).padStart(2, '0')}`}`;
}
const join = (xs: readonly string[]): string => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join('، ')} و${xs[xs.length - 1]}`);
const range = (from: string, to: string): string => `من ${clockOf(from)} لـ${clockOf(to)}`;

function minutesOf(m: number): string {
  if (m > 0 && m % 1440 === 0) return m === 1440 ? 'يوم' : m === 2880 ? 'يومين' : `${m / 1440} أيام`;
  if (m > 0 && m % 60 === 0) return m === 60 ? 'ساعة' : m === 120 ? 'ساعتين' : `${m / 60} ساعات`;
  return `${m} دقيقة`;
}

function schedulePhrase(s: Schedule): string {
  const at = (t?: string) => (t ? [`الساعة ${clockOf(t)}`] : []);
  const days = (w?: number[]) => (w && w.length > 0 ? [`كل ${join(w.map((d) => DAYS[d]))}`] : []);
  switch (s.kind) {
    case 'RECURRING':
      return [...(s.weekdays.length > 0 ? days(s.weekdays) : ['كل يوم']), ...(s.window ? [range(s.window.from, s.window.to)] : [])].join(' ');
    case 'ONCE':
      return [s.date, ...at(s.at)].join(' ');
    case 'RANGE':
      return [`من ${s.from} لـ${s.to}`, ...days(s.weekdays), ...(s.window ? [range(s.window.from, s.window.to)] : [])].join(' ');
    case 'RELATIVE': {
      const day = s.unit === 'DAY' ? (s.offset === 0 ? 'اليوم' : s.offset === 1 ? 'بكرا' : s.offset === 2 ? 'بعد بكرا' : `بعد ${s.offset} أيام`) : s.offset === 0 ? 'هالأسبوع' : s.offset === 1 ? 'الأسبوع الجاي' : `بعد ${s.offset} أسابيع`;
      return [day, ...at(s.at), ...(s.window ? [range(s.window.from, s.window.to)] : [])].join(' ');
    }
  }
}

function whenPhrase(w: When): string {
  if (w.kind === 'SCHEDULE') return schedulePhrase(w.schedule);
  const event = eventByKey(w.event);
  return `${event?.labelAr ?? w.event}${w.threshold === undefined ? '' : ` ${w.threshold}`}${w.watch ? ` ${peersWord(w.watch)}` : ''}`;
}

/** «اليوم» / «اليوم − 3 يوم»: a relative day of a date condition, in words; a real date stays as it is. */
export function dayPhrase(v: string): string {
  if (!isRelativeDay(v)) return v;
  const n = relativeDaysBack(v);
  return n === 0 ? 'اليوم' : n === 1 ? 'مبارح' : n === 2 ? 'أول مبارح' : `اليوم − ${n} يوم`;
}

function conditionPhrase(c: Condition): string {
  const field = fieldByKey(c.field);
  const op = operatorByKey(c.operator);
  const list = Array.isArray(c.value) ? c.value : [c.value];
  const shown = list.map((v) => (field?.type === 'date' && typeof v === 'string' ? dayPhrase(v) : String(field?.values?.find((o) => o.value === v)?.labelAr ?? v)));
  if ((c.field === 'order.sinceLastCall' || c.field === 'order.sinceCancel') && typeof c.value === 'number') {
    const what = c.field === 'order.sinceLastCall' ? 'آخر اتصال' : 'الإلغاء';
    if (c.operator === 'gte' || c.operator === 'gt' || c.operator === 'olderThan') return `من ${what} أكتر من ${minutesOf(c.value)}`;
    if (c.operator === 'lte' || c.operator === 'lt' || c.operator === 'newerThan') return `من ${what} أقل من ${minutesOf(c.value)}`;
  }
  if (c.field === 'order.age' && typeof c.value === 'number') {
    if (c.operator === 'gte' || c.operator === 'gt' || c.operator === 'olderThan') return `أقدم من ${minutesOf(c.value)}`;
    if (c.operator === 'lte' || c.operator === 'lt' || c.operator === 'newerThan') return `أحدث من ${minutesOf(c.value)}`;
  }
  return `${field?.labelAr ?? c.field}${c.of ? ` ${peersWord(c.of)}` : ''} ${op?.labelAr ?? c.operator} ${c.operator === 'between' ? shown.join(' و') : join(shown)}`;
}

export const filterPhrases = (s: Selection): string[] => s.items.map((i) => ('op' in i ? `(${i.items.map((x) => ('op' in x ? '…' : conditionPhrase(x))).join(i.op === 'AND' ? ' و' : ' أو ')})` : conditionPhrase(i)));

const quotaText = (q: Quota): string => (q === 'UNLIMITED' ? 'بلا حد' : String(q));

/** «100 جديد و20 استرجاع، والباقي بلا حد»: the numbers per bucket; two buckets with the same number read as one. */
function perBucketPhrase(perBucket: NonNullable<Limits['perBucket']>, pulled: readonly BucketKey[]): string {
  const keys = pulled.length > 0 ? pulled : (Object.keys(perBucket) as BucketKey[]);
  const numbers = keys.flatMap((k) => (typeof perBucket[k] === 'number' ? [{ key: k, n: perBucket[k] as number }] : []));
  const winbackSame = numbers.filter((x) => x.key === 'WINBACK_NEW' || x.key === 'WINBACK_OLD');
  const merged = winbackSame.length === 2 && winbackSame[0].n === winbackSame[1].n;
  const parts: string[] = [];
  for (const { key, n } of numbers) {
    if (merged && key === 'WINBACK_OLD') continue;
    parts.push(`${n} ${merged && key === 'WINBACK_NEW' ? 'استرجاع' : NOUN[key]}`);
  }
  const rest = keys.length > numbers.length && numbers.length > 0;
  return `${join(parts)}${rest ? '، والباقي بلا حد' : ''}`;
}

const LIMIT_AR: Record<'perRun' | 'perHour' | 'perDay' | 'perAgent' | 'handAtOnce', string> = { perRun: 'بالتشغيلة', perHour: 'بالساعة', perDay: 'باليوم', perAgent: 'للموظفة', handAtOnce: 'بإيدها' };

function limitPhrases(l: Limits): string[] {
  const out: string[] = [];
  if (l.count !== undefined) out.push(`${l.count} طلب`);
  for (const k of ['perRun', 'perHour', 'perDay', 'perAgent', 'handAtOnce'] as const) if (l[k] !== undefined) out.push(`${quotaText(l[k] as Quota)} ${LIMIT_AR[k]}`);
  return out;
}

/** A quota «every N minutes» (MAT-2): said beside the limits — «2 جديد كل 30 دقيقة». */
function everyPhrases(actions: readonly Rule['then'][number][]): string[] {
  return actions.flatMap((a) => (a.action === 'QUOTA' && a.per === 'EVERY' ? [`${a.limit === 'UNLIMITED' ? 'بلا حد' : String(a.limit)}${typeof a.bucket === 'string' && bucketByKey(a.bucket) ? ` ${NOUN[a.bucket as BucketKey]}` : ''} ${everyWord(Number(a.everyMinutes))}`] : []));
}

function stackPhrase(stack: OrderingStack | undefined): string | null {
  if (!stack) return null;
  if (stack.none) return 'بلا ترتيب';
  const on = stack.pieces.filter((p) => p.on).map((p) => {
    const get = (k: string) => String(p.params[k] ?? '');
    switch (p.piece) {
      case 'TIME_WINDOW':
        return `طلبات ${range(get('from'), get('to'))} أول`;
      case 'FRESH_UNDER':
        return 'الطازج أول (مدة الطازج من الأرقام الأساسية)';
      case 'LATE_RETRY_SHARE':
        return `${get('percent')}% للإعادات المتأخرة`;
      case 'PROMISED_TIME':
        return 'الموعد الموعود أول';
      default:
        return sortPieceByKey(p.piece)?.labelAr ?? p.piece;
    }
  });
  return on.length > 0 ? on.join(' ثم ') : null;
}

const FEED_LANE_WORD: Readonly<Record<string, string>> = actionByKey('FEED')?.params.find((p) => p.key === 'lanes')?.valueLabelsAr ?? {};

/** What the rule's effects say, in the owner's words (P6b-3): the cycle's lanes in order, where a basket is fed from, the twins, a postpone. Names and numbers are the rule's own data. */
function effectPhrases(then: Rule['then']): string[] {
  return then.flatMap((a): string[] => {
    switch (a.action) {
      case 'CYCLE': {
        const slots = (Array.isArray(a.slots) ? a.slots : []) as { nameAr?: unknown; take?: unknown }[];
        return slots.length > 0 ? [`دورة: ${slots.map((s) => `«${String(s.nameAr)}» ${String(s.take)}`).join(' ثم ')}`] : [];
      }
      case 'FEED': {
        const lanes = (Array.isArray(a.lanes) ? a.lanes : []).map((l) => FEED_LANE_WORD[String(l)] ?? String(l));
        const bucket = typeof a.bucket === 'string' ? (bucketByKey(a.bucket)?.labelAr ?? a.bucket) : '';
        return [`«${bucket}» بتتغذّى من ${lanes.join(' ثم ')}`];
      }
      case 'TWINS':
        return [a.on === false ? 'توأم الطلب ما بيلحق السحب' : 'توأم الطلب يلحق السحب'];
      case 'POSTPONE': {
        const bucket = typeof a.bucket === 'string' ? (bucketByKey(a.bucket)?.labelAr ?? a.bucket) : '';
        return [`تأجيل «${bucket}» ${minutesOf(Number(a.minutes))}`];
      }
      default:
        return [];
    }
  });
}

function whoPhrase(names?: Names): { text: string; plural: boolean } {
  const users = (names?.users ?? []).map((n) => `موظفة ${n}`);
  const roles = (names?.roles ?? []).map((n) => `الدور ${n}`);
  const all = [...users, ...roles];
  return { text: all.join(' و'), plural: all.length > 1 };
}

/**
 * A rule that is NOT a pull rule, in the owner's words (P4-8): «لما يدخل طلب: لو وين وصل الطلب السابق هو لسا مفتوح · أبقي الأفضل وألغي الباقي · نبّه المشرفين: «…»». The pieces are the rule's own data
 * and the registry's words — the verdict, the window, the alert text, the list policy's numbers. A pull rule never comes here.
 */
function describeOtherTrigger(rule: Rule): string {
  const everything = rule.trigger === 'PERIODIC' ? (rule.everyMinutes ? `كل ${minutesOf(rule.everyMinutes)}` : TRIGGER_AR.PERIODIC) : TRIGGER_AR.INTAKE;
  const did = rule.then.flatMap((a): string[] => {
    switch (a.action) {
      case 'DUPLICATE':
        return [DUPLICATE_VERDICT_AR[a.verdict as keyof typeof DUPLICATE_VERDICT_AR] ?? String(a.verdict)];
      case 'DUPLICATE_WINDOW':
        return [typeof a.hours === 'number' ? `دوّر على المكرر بآخر ${a.hours} ساعة` : 'دوّر على المكرر بنفس يوم المتجر'];
      case 'ALERT':
        return [`نبّه ${a.toSupervisors === true ? 'مشرفي التأكيد' : 'اللي بالقاعدة'}: «${String(a.textAr)}»`];
      case 'LIST_POLICY':
        return [`اللي ما انلمس ${String(a.expireDays)} أيام برجع للبنك، وقايمة ما انلمست ${String(a.idleShifts)} نوبة بتنتقل لموظفة شغّالة`];
      default:
        return [];
    }
  });
  const body = [...(rule.filters ? filterPhrases(rule.filters).map((p, i) => (i === 0 ? `لو ${p}` : p)) : []), ...did, ...(rule.oneOff ? ['عابرة'] : [])];
  return `${everything}: ${body.length > 0 ? body.join(' · ') : 'ما في فعل'}`;
}

export function describeRule(rule: Rule, names?: Names): string {
  if (rule.trigger === 'INTAKE' || rule.trigger === 'PERIODIC') return describeOtherTrigger(rule);
  const pull = rule.then.find((a) => a.action === 'PULL');
  const buckets = ((pull?.buckets as BucketKey[] | undefined) ?? []).filter((b) => bucketByKey(b));
  const who = whoPhrase(names);
  const perBucket = rule.limits.perBucket ? perBucketPhrase(rule.limits.perBucket, buckets) : '';
  const [one, many] = rule.blend === 'ORDER' ? ['ترتّب', 'يرتّبوا'] : rule.blend === 'ADD' ? ['تسحب كمان', 'يسحبوا كمان'] : rule.blend === 'RESTRICT' ? ['تسحب بس', 'يسحبوا بس'] : ['تسحب', 'يسحبوا'];
  const verb = who.plural ? many : one;
  const what = rule.blend === 'ORDER' ? '' : perBucket !== '' ? perBucket : join(buckets.map((b) => NOUN[b]));
  const head = [who.text, perBucket !== '' || (rule.blend === 'ORDER' && who.text === '') ? '' : verb, what].filter((x) => x !== '').join(' ');
  const rest = [
    ...(rule.filters ? filterPhrases(rule.filters) : []),
    ...limitPhrases(rule.limits),
    ...everyPhrases(rule.then),
    ...effectPhrases(rule.then),
    ...(stackPhrase(pull?.stack as OrderingStack | undefined) ? [stackPhrase(pull?.stack as OrderingStack | undefined) as string] : []),
    ...(rule.when.kind === 'SCHEDULE' && (rule.when.schedule.kind === 'ONCE' || rule.when.schedule.kind === 'RELATIVE') ? ['مرة وحدة'] : []),
    ...(rule.oneOff ? ['عابرة'] : []),
  ];
  const body = [head, ...rest].filter((x) => x !== '').join(' · ');
  return `${whenPhrase(rule.when)}: ${body === '' ? 'ترتيب' : body}`;
}
