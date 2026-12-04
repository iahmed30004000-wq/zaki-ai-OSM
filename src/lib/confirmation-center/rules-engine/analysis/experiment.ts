import { EXPERIMENT_DAYS, ENGINE_LIMITS, validateRule, type Check, type EngineDocument, type Experiment, type Rule, type Schedule } from '../model';
import type { ExperimentChange } from '../guard';
import { SMALL_SAMPLE, SMALL_SAMPLE_AR } from '../performance/metrics';
import { compareFigures, type CompareRow } from './compare';
import type { HeatOrder } from './heatmap';

/**
 * «تجربة» (RE5c) — PURE. `planExperiment` turns «قاعدة A و B، N يوم» into REAL engine rules; `judgeExperiment` names the winner, or says the sample is not enough yet.
 *
 * THE PLAN. For each day of the N from `startDate` (the store's local calendar) one ordinary rule is generated: day 1 is a dated copy of A, day 2 of B, day 3 of A … The copy keeps everything the source
 * says (what it pulls, filters, limits, its weekdays and its hours) and only its schedule is made dated: `RANGE` from that day to that day. So the mask is the same for both arms — the same people
 * (the two sources must be assigned to the very same ones), the same hours — and each copy stops by itself at the end of its day (the engine's own date-range kind). A day the source itself would
 * not run on (its weekdays, its own date range) or on which an assigned girl rests gets no copy: that day the base rules work, and the judge counts only what the rules really dealt. Every copy is a normal rule: it goes through the
 * guard (`applyExperimentChange` → conflicts checked as a whole, all in or none), shows in the library and the canvas, and is undone by cancelling the experiment (which switches them OFF — never deletes).
 *
 * THE JUDGE. Only when the last day has passed AND each arm dealt `SMALL_SAMPLE` orders or more; otherwise «لسا ما كمّلت عيّنة كافية». Never a guess: a tie names nobody. The figures are RE5b's, side by side,
 * each with its «قاعدة الاحتساب». No money, no customer field, no model.
 */

export interface ExperimentAsk {
  id: string;
  nameAr: string;
  ruleAId: string;
  ruleBId: string;
  /** The store's local first day (`YYYY-MM-DD`). */
  startDate: string;
  days: number;
}
export interface Planned {
  experiment: Experiment;
  change: Extract<ExperimentChange, { kind: 'START_EXPERIMENT' }>;
}

const bad = (field: string, errorAr: string): Check<never> => ({ ok: false, field, errorAr });
const isDate = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

export const lastDayOf = (e: Pick<Experiment, 'startDate' | 'days'>): string => addDays(e.startDate, e.days - 1);
/** The id of a generated rule: stable and readable, `exp-<experiment>-d<day>-<arm>`. */
export const generatedId = (experimentId: string, day: number, arm: 'a' | 'b'): string => `exp-${experimentId}-d${day}-${arm}`;
export const isGeneratedId = (ruleId: string): boolean => ruleId.startsWith('exp-');

/** The dated schedule of one day for a source schedule, or null when the source would not run that day (its weekdays, its own dates). */
function datedSchedule(source: Schedule, date: string): Schedule | null {
  if (source.kind !== 'RECURRING' && source.kind !== 'RANGE') return null;
  if (source.kind === 'RANGE' && (date < source.from || date > source.to)) return null;
  const weekdays = source.weekdays ?? [];
  if (weekdays.length > 0 && !weekdays.includes(weekdayOf(date))) return null;
  return { kind: 'RANGE', from: date, to: date, ...(weekdays.length ? { weekdays } : {}), ...(source.window ? { window: source.window } : {}) };
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/**
 * `offWeekdays`: the weekdays on which an assigned girl rests — no copy is made for such a day (the guard refuses a rule on a rest day, and rightly), the base rules work it, and the judge counts only
 * what the rules really dealt. The door derives it from the real desk; the planner stays pure.
 */
export function planExperiment(document: EngineDocument, ask: ExperimentAsk, today: string, offWeekdays: readonly number[] = []): Check<Planned> {
  if (!ENGINE_LIMITS.idPattern.test(ask.id) || ask.id.length > 24) return bad('id', 'معرّف التجربة غلط (حروف وأرقام وشرطة، لحد 24).');
  if (!ask.nameAr.trim() || ask.nameAr.trim().length > 60) return bad('nameAr', 'اسم التجربة مطلوب (لحد 60 حرف).');
  if ((document.experiments ?? []).some((e) => e.id === ask.id)) return bad('id', 'معرّف التجربة مستخدم.');
  if (!Number.isInteger(ask.days) || ask.days < EXPERIMENT_DAYS.min || ask.days > EXPERIMENT_DAYS.max) return bad('days', `عدد أيام التجربة بين ${EXPERIMENT_DAYS.min} و${EXPERIMENT_DAYS.max}.`);
  if (!isDate(ask.startDate)) return bad('startDate', 'تاريخ البداية بشكل سنة-شهر-يوم.');
  if (ask.startDate < today) return bad('startDate', 'تاريخ البداية فات — اختاري اليوم أو يوم جاي.');
  if (ask.ruleAId === ask.ruleBId) return bad('ruleBId', 'اختاري قاعدتين مختلفتين.');
  const find = (id: string): Rule | undefined => document.rules.find((r) => r.id === id);
  const [a, b] = [find(ask.ruleAId), find(ask.ruleBId)];
  if (!a || !b) return bad(a ? 'ruleBId' : 'ruleAId', 'القاعدة مش موجودة.');
  if (isGeneratedId(a.id) || isGeneratedId(b.id)) return bad('ruleAId', 'ما بتنعمل تجربة على قاعدة طالعة من تجربة ثانية.');
  for (const r of [a, b]) {
    if (r.oneOff) return bad('ruleAId', `القاعدة «${r.nameAr}» عابرة — التجربة بتشتغل على قواعد عادية.`);
    if (r.when.kind !== 'SCHEDULE' || (r.when.schedule.kind !== 'RECURRING' && r.when.schedule.kind !== 'RANGE')) {
      return bad('ruleAId', `القاعدة «${r.nameAr}» مش على جدول أيام وساعات (أو بحدث) — التجربة بتحتاج قاعدة بجدول أسبوعي أو بين تاريخين.`);
    }
  }
  const people = (id: string) => document.assignments.find((x) => x.ruleId === id);
  const [pa, pb] = [people(a.id), people(b.id)];
  if (!pa || !pb || (pa.userIds.length === 0 && pa.roleIds.length === 0) || (pb.userIds.length === 0 && pb.roleIds.length === 0)) return bad('ruleAId', 'لازم القاعدتين تكونوا معيّنين لموظفات.');
  if (!sameSet(pa.userIds, pb.userIds) || !sameSet(pa.roleIds, pb.roleIds)) return bad('ruleBId', 'لازم القاعدتين لنفس الموظفات بالضبط — غير هيك المقارنة مش عادلة.');

  const rules: Planned['change']['rules'] = [];
  const arm = { a: [] as string[], b: [] as string[] };
  for (let k = 0; k < ask.days; k++) {
    const date = addDays(ask.startDate, k);
    const side = k % 2 === 0 ? 'a' : 'b';
    const source = side === 'a' ? a : b;
    if (source.when.kind !== 'SCHEDULE') continue;
    if (offWeekdays.includes(weekdayOf(date))) continue;
    const schedule = datedSchedule(source.when.schedule, date);
    if (!schedule) continue;
    const id = generatedId(ask.id, k + 1, side);
    const copy: Record<string, unknown> = {
      ...source, id, nameAr: `${ask.nameAr.trim()} — يوم ${k + 1} (${side === 'a' ? 'أ' : 'ب'})`, enabled: true, locked: false, oneOff: false, end: null, when: { kind: 'SCHEDULE', schedule },
    };
    for (const life of ['startedAt', 'endedAt', 'endReason']) delete copy[life];
    const checked = validateRule(copy);
    if (!checked.ok) return bad(`rule.${checked.field}`, checked.errorAr);
    rules.push({ rule: checked.value, assignment: { userIds: [...pa.userIds], roleIds: [...pa.roleIds] } });
    arm[side].push(id);
  }
  if (arm.a.length === 0 || arm.b.length === 0) return bad('days', 'القاعدتين ما بيشتغلوا بأيام التجربة (حسب أيامهم أو تاريخهم) — زيدي الأيام أو غيّري البداية.');
  if (document.rules.length + rules.length > ENGINE_LIMITS.rulesMax) return bad('days', 'القواعد كتير — ما بتتسع تجربة جديدة.');
  const experiment: Experiment = { id: ask.id, nameAr: ask.nameAr.trim(), ruleAId: a.id, ruleBId: b.id, armRuleIds: arm, startDate: ask.startDate, days: ask.days, status: 'RUNNING' };
  return { ok: true, value: { experiment, change: { kind: 'START_EXPERIMENT', experiment, rules } } };
}

// ───────────────────────── the judge ─────────────────────────

export const NOT_ENOUGH_AR = 'لسا ما كمّلت عيّنة كافية';

export interface Verdict {
  /** `DONE` = a winner (or a tie) is named; `WAITING` = not yet; the sentence says why. */
  state: 'DONE' | 'WAITING';
  winner: 'A' | 'B' | 'TIE' | null;
  /** The days left (0 once the last day has passed). */
  daysLeft: number;
  a: { orders: number; enough: boolean };
  b: { orders: number; enough: boolean };
  rows: CompareRow[];
  verdictAr: string;
  /** «قاعدة الاحتساب» of the figure the verdict stands on. Always present. */
  ruleAr: string;
}

export const VERDICT_RULE_AR = 'الحكم على نسبة «تأكدت %»: الطلبات اللي صارت «مؤكدة» ÷ كل الطلبات اللي سحبتها قواعد كل طرف بأيامه، بعد ما تخلص الأيام وتكمل عيّنة كل طرف 30 طلب.';

export function judgeExperiment(experiment: Experiment, orders: readonly HeatOrder[], today: string, nameOf: (ruleId: string) => string): Verdict {
  const idsA = new Set(experiment.armRuleIds.a);
  const idsB = new Set(experiment.armRuleIds.b);
  const ownA: HeatOrder[] = [];
  const ownB: HeatOrder[] = [];
  for (const o of orders) {
    const inA = o.rules.some((r) => idsA.has(r));
    const inB = o.rules.some((r) => idsB.has(r));
    if (inA && !inB) ownA.push(o);
    else if (inB && !inA) ownB.push(o);
  }
  const last = lastDayOf(experiment);
  const daysLeft = today <= last ? Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) + 1 : 0;
  const rows = compareFigures(ownA, ownB);
  const enoughA = ownA.length >= SMALL_SAMPLE;
  const enoughB = ownB.length >= SMALL_SAMPLE;
  const base = { daysLeft, a: { orders: ownA.length, enough: enoughA }, b: { orders: ownB.length, enough: enoughB }, rows, ruleAr: VERDICT_RULE_AR };
  const waiting = (why: string): Verdict => ({ ...base, state: 'WAITING', winner: null, verdictAr: `${NOT_ENOUGH_AR} — ${why}` });
  if (experiment.status === 'CANCELLED') return waiting('التجربة انلغت');
  if (today <= last) return waiting(`باقي ${daysLeft} ${daysLeft === 1 ? 'يوم' : 'أيام'}`);
  if (!enoughA || !enoughB) return waiting(`${SMALL_SAMPLE_AR}: ${ownA.length} و${ownB.length} طلب، والمطلوب ${SMALL_SAMPLE} لكل طرف`);
  const main = rows.find((r) => r.key === 'confirmed');
  if (!main || main.diff === null) return waiting('ما في طلبات تنحسب منها نسبة التأكيد');
  const [nameA, nameB] = [nameOf(experiment.ruleAId), nameOf(experiment.ruleBId)];
  if (main.diff === 0) return { ...base, state: 'DONE', winner: 'TIE', verdictAr: `متساويتين بنسبة التأكيد (${main.a.value}%) على ${ownA.length} و${ownB.length} طلب — ما في فايز.` };
  const aWins = main.better === 'A';
  const [win, lose] = aWins ? [nameA, nameB] : [nameB, nameA];
  const [wv, lv] = aWins ? [main.a.value, main.b.value] : [main.b.value, main.a.value];
  return { ...base, state: 'DONE', winner: aWins ? 'A' : 'B', verdictAr: `الفايزة: ${win} (${wv}%) على ${lose} (${lv}%) — فرق ${Math.abs(main.diff)} نقطة، على ${ownA.length} و${ownB.length} طلب.` };
}
