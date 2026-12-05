import type { Limits, Pattern, OrderingStack, Quota, Rule, Schedule, When } from '@/lib/confirmation-center/rules-engine/model';
import { bucketByKey, eventByKey, sortPieceByKey, type BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import { NOUN, clockOf, filterPhrases, join, patternSentence } from '@/lib/confirmation-center/rules-engine/plain-words';

export { clockOf, filterPhrases };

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
const range = (from: string, to: string): string => `من ${clockOf(from)} لـ${clockOf(to)}`;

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
  return `${event?.labelAr ?? w.event}${w.threshold === undefined ? '' : ` ${w.threshold}`}`;
}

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

function stackPhrase(stack: OrderingStack | undefined): string | null {
  if (!stack) return null;
  if (stack.none) return 'بلا ترتيب';
  const on = stack.pieces.filter((p) => p.on).map((p) => {
    const get = (k: string) => String(p.params[k] ?? '');
    switch (p.piece) {
      case 'TIME_WINDOW':
        return `طلبات ${range(get('from'), get('to'))} أول`;
      case 'FRESH_UNDER':
        return `الطازج (أقل من ${get('minutes')} دقيقة) أول`;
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

function whoPhrase(names?: Names): { text: string; plural: boolean } {
  const users = (names?.users ?? []).map((n) => `موظفة ${n}`);
  const roles = (names?.roles ?? []).map((n) => `الدور ${n}`);
  const all = [...users, ...roles];
  return { text: all.join(' و'), plural: all.length > 1 };
}

export function describeRule(rule: Rule, names?: Names): string {
  const pull = rule.then.find((a) => a.action === 'PULL');
  const sequence = rule.then.find((a) => a.action === 'PATTERN')?.pattern as Pattern | undefined;
  const buckets = ((pull?.buckets as BucketKey[] | undefined) ?? []).filter((b) => bucketByKey(b));
  const who = whoPhrase(names);
  const perBucket = rule.limits.perBucket ? perBucketPhrase(rule.limits.perBucket, buckets) : '';
  const [one, many] = rule.blend === 'ORDER' ? ['ترتّب', 'يرتّبوا'] : rule.blend === 'ADD' ? ['تسحب كمان', 'يسحبوا كمان'] : rule.blend === 'RESTRICT' ? ['تسحب بس', 'يسحبوا بس'] : ['تسحب', 'يسحبوا'];
  const verb = who.plural ? many : one;
  const what = rule.blend === 'ORDER' ? '' : perBucket !== '' ? perBucket : join(buckets.map((b) => NOUN[b]));
  const head = sequence ? [who.text, who.plural ? 'يسحبوا بنمط' : 'تسحب بنمط', patternSentence(sequence)].filter((x) => x !== '').join(' ') : [who.text, perBucket !== '' || (rule.blend === 'ORDER' && who.text === '') ? '' : verb, what].filter((x) => x !== '').join(' ');
  const rest = [
    ...(rule.filters ? filterPhrases(rule.filters) : []),
    ...limitPhrases(rule.limits),
    ...(stackPhrase(pull?.stack as OrderingStack | undefined) ? [stackPhrase(pull?.stack as OrderingStack | undefined) as string] : []),
    ...(rule.when.kind === 'SCHEDULE' && (rule.when.schedule.kind === 'ONCE' || rule.when.schedule.kind === 'RELATIVE') ? ['مرة وحدة'] : []),
    ...(rule.oneOff ? ['عابرة'] : []),
  ];
  const body = [head, ...rest].filter((x) => x !== '').join(' · ');
  return `${whenPhrase(rule.when)}: ${body === '' ? 'ترتيب' : body}`;
}
