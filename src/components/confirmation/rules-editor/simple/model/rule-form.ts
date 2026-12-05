import { choiceBlocked, type GuardState } from '@/lib/confirmation-center/rules-engine/guard';
import { validateRule, type Action, type Check, type End, type OrderingStack, type Rule } from '@/lib/confirmation-center/rules-engine/model';
import { FALLBACK_MINUTES, fallbackSourceByKey, bucketByKey, type FallbackOrder, type BucketKey, type Option, type SortPieceKey } from '@/lib/confirmation-center/rules-engine/registry';
import { describeRule, type Names } from './describe';
import { UNIT_MINUTES, addDays, defaultEnd, endPhraseAr, nextWeekOf, tomorrowOf, untilOffers, type DurationUnit, type EndKind } from './one-off';
import { EMPTY_STACK, WIRED, addPiece, moveByKeyboard, removePiece, reorderStack, reorderSources, setPieceOn, setPieceParams, sourceParamsOf, sourceParamsToPiece, toggleSource, type SourceParams } from './stack';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE RULE BUILDER'S FORM (RE3b; pure, nothing reads it yet): «اسم · شو بتسحب · من / لـ · الأيام · الترتيب · ترتيب المصدر · احفظ القاعدة».
 *
 * The form is a `Rule` in editable pieces. Whatever the form does not edit (a one-off's end, the filters, the quotas, a schedule that is not «كل أسبوع»…) rides in `keep` and
 * comes back untouched, so opening a rule and saving it again changes nothing the owner did not touch (`ruleOfForm(formOfRule(r))` is `r`). Validation is the engine's
 * own (`validateRule`, one Arabic sentence); whether the CHOICES conflict is asked of the engine's `choiceBlocked` — never judged here.
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface RuleForm {
  id: string;
  nameAr: string;
  enabled: boolean;
  buckets: BucketKey[];
  /** `HH:mm`, or '' for «all day». */
  from: string;
  to: string;
  /** Empty = every day. */
  weekdays: number[];
  /**
   * RECURRING: «كل يوم / أيام معيّنة». ONCE: «مرة وحدة» (`date`, and `from` as the hour it starts). RANGE: «من تاريخ لتاريخ» (`rangeFrom`…`rangeTo`, with the days and hours above).
   * FIXED: the rule has its own timing (a relative one, an event) and the fields above are only shown.
   */
  timing: 'RECURRING' | 'ONCE' | 'RANGE' | 'FIXED';
  date: string;
  rangeFrom: string;
  rangeTo: string;
  /** «عابرة»: the rule ends by itself. Its `end` is the engine's own `End`; an invalid one is judged by `validateRule`, never here. */
  oneOff: boolean;
  end: End | null;
  stack: OrderingStack;
  /** «نقل بين السلال» (RE5b-3): the rule's MOVE hops, in order; both sides are shared buckets. A half-chosen hop is kept (`''`) until the owner finishes it. */
  moves: { from: BucketKey | ''; to: BucketKey | '' }[];
  /**
   * «لما يخلص الجاهز»: null = the rule has none. `list` is the owner's ordered list (his sources, his order, each with its own inner order) — empty until he adds; an empty list does not save.
   * `minMinutes` has NO default (null until he fills it; needed when the list has a «لا رد» or follow-up item), `maxAttempts` is optional. A rule that has it stands alone — no basket, no move.
   */
  fallback: { list: { source: string; order: FallbackOrder }[]; minMinutes: number | null; maxAttempts: number | null } | null;
  /** The pieces «بلا» put aside, so un-choosing «بلا» brings them back with their settings. */
  stashed: OrderingStack['pieces'];
  keep: Rule;
}

export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;

const SKELETON = (id: string): Rule => ({
  id,
  nameAr: '',
  enabled: true,
  locked: false,
  blend: 'REPLACE',
  when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } },
  filters: null,
  then: [{ action: 'PULL', buckets: [] }],
  limits: {},
  end: null,
  oneOff: false,
});

export const emptyForm = (id: string): RuleForm => formOfRule(SKELETON(id));

const pullOf = (rule: Rule): Action | undefined => rule.then.find((a) => a.action === 'PULL');

export function formOfRule(rule: Rule): RuleForm {
  const pull = pullOf(rule);
  const when = rule.when;
  const schedule = when.kind === 'SCHEDULE' ? when.schedule : null;
  const recurring = schedule?.kind === 'RECURRING' ? schedule : null;
  const once = schedule?.kind === 'ONCE' ? schedule : null;
  const range = schedule?.kind === 'RANGE' ? schedule : null;
  const windowed = recurring ?? range;
  return {
    id: rule.id,
    nameAr: rule.nameAr,
    enabled: rule.enabled,
    buckets: [...((pull?.buckets as BucketKey[] | undefined) ?? [])],
    from: once ? (once.at ?? '') : (windowed?.window?.from ?? ''),
    to: windowed?.window?.to ?? '',
    weekdays: [...(recurring?.weekdays ?? range?.weekdays ?? [])],
    timing: recurring ? 'RECURRING' : once ? 'ONCE' : range ? 'RANGE' : 'FIXED',
    date: once?.date ?? '',
    rangeFrom: range?.from ?? '',
    rangeTo: range?.to ?? '',
    oneOff: rule.oneOff,
    end: rule.end,
    stack: (pull?.stack as OrderingStack | undefined) ?? EMPTY_STACK,
    moves: rule.then.filter((a) => a.action === 'MOVE').map((a) => ({ from: String(a.from) as BucketKey, to: String(a.to) as BucketKey })),
    fallback: fallbackOf(rule),
    stashed: [],
    keep: rule,
  };
}

const FALLBACK = 'FALLBACK_LIST';
function fallbackOf(rule: Rule): RuleForm['fallback'] {
  const a = rule.then.find((x) => x.action === FALLBACK);
  return a
    ? { list: Array.isArray(a.list) ? (a.list as { source: string; order: FallbackOrder }[]).map((i) => ({ source: i.source, order: i.order })) : [], minMinutes: typeof a.minMinutes === 'number' ? a.minMinutes : null, maxAttempts: typeof a.maxAttempts === 'number' ? a.maxAttempts : null }
    : null;
}

export function ruleOfForm(form: RuleForm): Rule {
  const { keep } = form;
  const hasStack = form.stack.none || form.stack.pieces.length > 0;
  const pull = (a: Action): Action => {
    const rest = Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'stack' && k !== 'buckets'));
    return { ...rest, action: 'PULL', buckets: [...form.buckets], ...(hasStack && { stack: form.stack }) };
  };
  const at = keep.then.findIndex((a) => a.action === 'PULL');
  // The MOVE actions are the form's `moves` (a half-chosen hop is not written; validation says so). A move-only layer has no PULL: it leaves her buckets alone.
  const others = keep.then.filter((a) => a.action !== 'MOVE' && a.action !== FALLBACK);
  const moveActions: Action[] = form.moves.filter((m) => m.from !== '' && m.to !== '').map((m) => ({ action: 'MOVE', from: m.from, to: m.to }));
  const moveOnly = form.buckets.length === 0 && form.moves.length > 0;
  const pulled = moveOnly ? others.filter((a) => a.action !== 'PULL') : at < 0 ? [pull({ action: 'PULL' }), ...others] : others.map((a) => (a.action === 'PULL' ? pull(a) : a));
  // «لما يخلص الجاهز» stands alone (it is an effect under «يضيف»): with it, the rule is just that action — a half-filled one is not written, and `validateForm` says what is missing.
  const fb = form.fallback;
  const fallbackAction: Action[] = fb && fb.list.length > 0 ? [{ action: FALLBACK, list: fb.list.map((i) => ({ source: i.source, order: i.order })), ...(fb.minMinutes !== null && { minMinutes: fb.minMinutes }), ...(fb.maxAttempts !== null && { maxAttempts: fb.maxAttempts }) }] : [];
  const then = fb ? [...others.filter((a) => a.action !== 'PULL'), ...fallbackAction] : [...pulled, ...moveActions];
  const window = form.from !== '' && form.to !== '' ? { from: form.from, to: form.to } : undefined;
  const days = form.weekdays.length > 0 ? { weekdays: [...form.weekdays] } : {};
  const when: Rule['when'] =
    form.timing === 'RECURRING'
      ? { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [...form.weekdays], ...(window && { window }) } }
      : form.timing === 'ONCE'
        ? { kind: 'SCHEDULE', schedule: { kind: 'ONCE', date: form.date, ...(form.from !== '' && { at: form.from }) } }
        : form.timing === 'RANGE'
          ? { kind: 'SCHEDULE', schedule: { kind: 'RANGE', from: form.rangeFrom, to: form.rangeTo, ...days, ...(window && { window }) } }
          : keep.when;
  const rule: Rule = { ...keep, id: form.id, nameAr: form.nameAr, enabled: form.enabled, when, then, oneOff: form.oneOff, end: form.end, ...(fb && { blend: 'ADD' as const }) };
  // A rule that is no longer a one-off has no life to carry (the engine refuses a start/end on one that is not).
  if (!form.oneOff) for (const life of ['startedAt', 'endedAt', 'endReason'] as const) delete rule[life];
  return rule;
}

/** The sentence a save would be refused with, or the checked rule. The engine's validators speak; only «what is not wired yet» and the half-window are said here. */
export function validateForm(form: RuleForm): Check<Rule> {
  const fb = form.fallback;
  if (fb) {
    if (form.buckets.length > 0 || form.moves.length > 0) return { ok: false, field: 'fallback', errorAr: '«لما يخلص الجاهز» قاعدة لحالها — شيلي السلال والنقل منها' };
    if (fb.list.length === 0) return { ok: false, field: 'fallback.list', errorAr: 'القائمة فاضية — زيدي بند واحد على الأقل (لا رد 1، لا رد 2، المسترجعة…)، أو طفّي القاعدة' };
    const needsMinutes = fb.list.some((i) => fallbackSourceByKey(i.source)?.kind !== 'POOL');
    if (needsMinutes && fb.minMinutes === null) return { ok: false, field: 'fallback.minMinutes', errorAr: `لازم تحدّدي كم دقيقة من آخر «لا رد» (من ${FALLBACK_MINUTES.min} لـ${FALLBACK_MINUTES.max})` };
    if (fb.minMinutes !== null && (!Number.isInteger(fb.minMinutes) || fb.minMinutes < FALLBACK_MINUTES.min || fb.minMinutes > FALLBACK_MINUTES.max)) return { ok: false, field: 'fallback.minMinutes', errorAr: `الدقائق من آخر «لا رد» من ${FALLBACK_MINUTES.min} لـ${FALLBACK_MINUTES.max}` };
  }
  if (form.moves.some((m) => (m.from === '') !== (m.to === '') || (m.from === '' && m.to === ''))) return { ok: false, field: 'moves', errorAr: 'النقل: اختاري السلة اللي بتنقل منها واللي بتنقل إلها' };
  if (form.timing !== 'ONCE' && form.timing !== 'FIXED' && (form.from === '') !== (form.to === '')) return { ok: false, field: 'window', errorAr: 'حددي ساعة البداية وساعة النهاية مع بعض، أو اتركيهم فاضيين' };
  const unwiredBucket = form.buckets.find((b) => !WIRED.buckets.some((w) => w.key === b));
  if (unwiredBucket) return { ok: false, field: 'buckets', errorAr: `«${bucketByKey(unwiredBucket)?.labelAr ?? unwiredBucket}» لسا مش شغّالة بالسحب — شيليها من القاعدة` };
  const unwiredPiece = form.stack.pieces.find((p) => !WIRED.sortPieces.some((w) => w.key === p.piece));
  if (unwiredPiece) return { ok: false, field: 'stack', errorAr: `قطعة الترتيب «${unwiredPiece.piece}» لسا مش شغّالة — شيليها من الترتيب` };
  return validateRule(ruleOfForm(form));
}

export interface FormPreview {
  rule: Rule | null;
  /** The live sentence under the form («القاعدة بالمختصر»); null while the form is not a valid rule. */
  sentenceAr: string | null;
  errorAr: string | null;
}

/** The rule in one line: the engine's sentence, and — for a one-off — how it ends. */
const sentenceOf = (rule: Rule, names?: Names): string => (rule.oneOff && rule.end ? `${describeRule(rule, names)} · ${endPhraseAr(rule.end)}` : describeRule(rule, names));

export function previewOf(form: RuleForm, names?: Names): FormPreview {
  const checked = validateForm(form);
  return checked.ok ? { rule: checked.value, sentenceAr: sentenceOf(checked.value, names), errorAr: null } : { rule: null, sentenceAr: null, errorAr: checked.errorAr };
}

// ───────────────────────── the chips ─────────────────────────

export interface BucketChip {
  key: BucketKey;
  labelAr: string;
  on: boolean;
  /** The reason the chip is greyed (its tooltip); null when choosing it is fine. */
  blockedAr: string | null;
}

/** «شو بتسحب»: only the WIRED buckets. With the saved state, each chip carries the engine's own `choiceBlocked` reason for the set it would make. */
export function bucketChips(form: RuleForm, state?: GuardState): BucketChip[] {
  const draft = ruleOfForm({ ...form, nameAr: form.nameAr.trim() === '' ? 'قاعدة' : form.nameAr });
  return WIRED.buckets.map((b) => {
    const on = form.buckets.includes(b.key);
    const next = toggled(form.buckets, b.key);
    const blockedAr = next.length === 0 ? 'لازم تبقى سلة وحدة على الأقل' : state ? choiceBlocked(state, { rule: draft }, 'pullBuckets', next) : null;
    return { key: b.key, labelAr: b.labelAr, on, blockedAr };
  });
}

const toggled = <T,>(xs: readonly T[], x: T): T[] => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

// ───────────────────────── the reducer ─────────────────────────

export type FormAction =
  | { type: 'NAME'; nameAr: string }
  | { type: 'ENABLED'; enabled: boolean }
  | { type: 'FALLBACK_ON'; on: boolean }
  | { type: 'FALLBACK_SET'; minMinutes: number | null; maxAttempts: number | null }
  | { type: 'FALLBACK_ADD'; source: string }
  | { type: 'FALLBACK_REMOVE'; index: number }
  | { type: 'FALLBACK_MOVE'; index: number; direction: 'up' | 'down' }
  | { type: 'FALLBACK_ORDER'; index: number; order: FallbackOrder }
  | { type: 'MOVE_ADD' }
  | { type: 'MOVE_SET'; index: number; from: BucketKey | ''; to: BucketKey | '' }
  | { type: 'MOVE_REMOVE'; index: number }
  | { type: 'BUCKET'; key: BucketKey }
  | { type: 'TIME'; from: string; to: string }
  | { type: 'DAY'; day: number }
  | { type: 'SCHEDULE'; kind: 'DAILY' | 'WEEKDAYS' | 'ONCE' | 'RANGE' | 'TOMORROW' | 'NEXT_WEEK'; today: string }
  | { type: 'DATE'; date: string }
  | { type: 'RANGE_DATES'; from: string; to: string }
  | { type: 'ONE_OFF'; on: boolean; today: string }
  | { type: 'END_KIND'; kind: EndKind; today: string }
  | { type: 'END_AT'; date: string }
  | { type: 'END_DURATION'; amount: number; unit: DurationUnit }
  | { type: 'END_COUNT'; count: number }
  | { type: 'END_UNTIL'; bucket: string }
  | { type: 'ADD_PIECE'; piece: SortPieceKey }
  | { type: 'PIECE_ON'; piece: SortPieceKey; on: boolean }
  | { type: 'PIECE_PARAMS'; piece: SortPieceKey; params: Record<string, unknown> }
  | { type: 'REMOVE_PIECE'; piece: SortPieceKey }
  | { type: 'NONE'; none: boolean }
  | { type: 'REORDER_STACK'; from: number; to: number }
  | { type: 'KEY_MOVE'; index: number; direction: 'up' | 'down' }
  | { type: 'SOURCE_TOGGLE'; source: string }
  | { type: 'SOURCE_REORDER'; from: number; to: number; live: readonly Option[] };

const withStack = (f: RuleForm, stack: OrderingStack): RuleForm => (stack === f.stack ? f : { ...f, stack });

function onSources(f: RuleForm, change: (s: SourceParams) => SourceParams): RuleForm {
  const piece = f.stack.pieces.find((p) => p.piece === 'SOURCE_RANK');
  return piece ? withStack(f, setPieceParams(f.stack, 'SOURCE_RANK', sourceParamsToPiece(change(sourceParamsOf(piece.params))))) : f;
}

/** The schedule chips. «بكرا» and «الأسبوع الجاي» are written as the dated schedule they mean (a day, a week) from the store's today — the kinds the pull is proven on. */
function withSchedule(f: RuleForm, kind: 'DAILY' | 'WEEKDAYS' | 'ONCE' | 'RANGE' | 'TOMORROW' | 'NEXT_WEEK', today: string): RuleForm {
  switch (kind) {
    case 'DAILY':
      return { ...f, timing: 'RECURRING', weekdays: [] };
    case 'WEEKDAYS':
      return { ...f, timing: 'RECURRING' };
    case 'ONCE':
      return { ...f, timing: 'ONCE', date: f.date || today };
    case 'TOMORROW':
      return { ...f, timing: 'ONCE', date: tomorrowOf(today) };
    case 'RANGE':
      return { ...f, timing: 'RANGE', rangeFrom: f.rangeFrom || today, rangeTo: f.rangeTo || addDays(today, 6) };
    case 'NEXT_WEEK': {
      const week = nextWeekOf(today);
      return { ...f, timing: 'RANGE', rangeFrom: week.from, rangeTo: week.to, weekdays: [] };
    }
  }
}

export function reduceForm(f: RuleForm, a: FormAction): RuleForm {
  switch (a.type) {
    case 'NAME':
      return { ...f, nameAr: a.nameAr };
    case 'ENABLED':
      return { ...f, enabled: a.enabled };
    case 'FALLBACK_ON':
      return a.on ? (f.fallback ? f : { ...f, fallback: { list: [], minMinutes: null, maxAttempts: null } }) : { ...f, fallback: null };
    case 'FALLBACK_SET':
      return f.fallback ? { ...f, fallback: { ...f.fallback, minMinutes: a.minMinutes, maxAttempts: a.maxAttempts } } : f;
    case 'FALLBACK_ADD':
      return f.fallback && fallbackSourceByKey(a.source) && !f.fallback.list.some((i) => i.source === a.source) ? { ...f, fallback: { ...f.fallback, list: [...f.fallback.list, { source: a.source, order: 'NEAREST_DUE' }] } } : f;
    case 'FALLBACK_REMOVE':
      return f.fallback ? { ...f, fallback: { ...f.fallback, list: f.fallback.list.filter((_, i) => i !== a.index) } } : f;
    case 'FALLBACK_MOVE': {
      if (!f.fallback) return f;
      const to = a.direction === 'up' ? a.index - 1 : a.index + 1;
      if (a.index < 0 || a.index >= f.fallback.list.length || to < 0 || to >= f.fallback.list.length) return f;
      const list = [...f.fallback.list];
      [list[a.index], list[to]] = [list[to], list[a.index]];
      return { ...f, fallback: { ...f.fallback, list } };
    }
    case 'FALLBACK_ORDER':
      return f.fallback ? { ...f, fallback: { ...f.fallback, list: f.fallback.list.map((i, n) => (n === a.index ? { ...i, order: a.order } : i)) } } : f;
    case 'MOVE_ADD':
      return { ...f, moves: [...f.moves, { from: '', to: '' }] };
    case 'MOVE_SET':
      return a.index === f.moves.length ? { ...f, moves: [...f.moves, { from: a.from, to: a.to }] } : a.index >= 0 && a.index < f.moves.length ? { ...f, moves: f.moves.map((m, i) => (i === a.index ? { from: a.from, to: a.to } : m)) } : f;
    case 'MOVE_REMOVE':
      return { ...f, moves: f.moves.filter((_, i) => i !== a.index) };
    case 'BUCKET':
      return WIRED.buckets.some((b) => b.key === a.key) || f.buckets.includes(a.key) ? { ...f, buckets: toggled(f.buckets, a.key) } : f;
    case 'TIME':
      return { ...f, from: a.from, to: a.to };
    case 'DAY':
      return Number.isInteger(a.day) && a.day >= 0 && a.day <= 6 ? { ...f, weekdays: toggled(f.weekdays, a.day).sort((x, y) => x - y) } : f;
    case 'SCHEDULE':
      return withSchedule(f, a.kind, a.today);
    case 'DATE':
      return { ...f, date: a.date };
    case 'RANGE_DATES':
      return { ...f, rangeFrom: a.from, rangeTo: a.to };
    case 'ONE_OFF':
      return a.on === f.oneOff ? f : a.on ? { ...f, oneOff: true, end: f.end ?? defaultEnd('DURATION', a.today) } : { ...f, oneOff: false, end: null };
    case 'END_KIND':
      return { ...f, end: defaultEnd(a.kind, a.today) };
    case 'END_AT':
      return { ...f, end: { at: a.date } };
    case 'END_DURATION':
      return { ...f, end: { durationMinutes: a.amount * UNIT_MINUTES[a.unit] } };
    case 'END_COUNT':
      return { ...f, end: { count: a.count } };
    case 'END_UNTIL': {
      const offer = untilOffers().find((o) => o.bucket === a.bucket);
      return offer ? { ...f, end: { until: offer.until } } : f;
    }
    case 'ADD_PIECE':
      return withStack(f, addPiece(f.stack, a.piece));
    case 'PIECE_ON':
      return withStack(f, setPieceOn(f.stack, a.piece, a.on));
    case 'PIECE_PARAMS':
      return withStack(f, setPieceParams(f.stack, a.piece, a.params));
    case 'REMOVE_PIECE':
      return withStack(f, removePiece(f.stack, a.piece));
    case 'NONE':
      if (a.none === f.stack.none) return f;
      return a.none ? { ...f, stack: { none: true, pieces: [] }, stashed: f.stack.pieces } : { ...f, stack: { none: false, pieces: f.stashed }, stashed: [] };
    case 'REORDER_STACK':
      return withStack(f, reorderStack(f.stack, a.from, a.to));
    case 'KEY_MOVE':
      return withStack(f, moveByKeyboard(f.stack, a.index, a.direction));
    case 'SOURCE_TOGGLE':
      return onSources(f, (s) => toggleSource(s, a.source));
    case 'SOURCE_REORDER':
      return onSources(f, (s) => reorderSources(s, a.live, a.from, a.to));
  }
}
