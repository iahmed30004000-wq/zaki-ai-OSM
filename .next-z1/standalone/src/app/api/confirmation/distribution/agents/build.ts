import type { CenterAgent } from '@/lib/confirmation-center/conflicts';
import { decidePull, type PullDecision } from '@/lib/confirmation-center/pull-decision';
import type { CenterSettings } from '@/lib/confirmation-center/settings-model';
import type { AgentStatusKind, NextPullReason, StripAgent, StripNumbers } from '@/components/confirmation/distribution/strip/types';

/**
 * THE AGENTS STRIP, DECIDED. Pure: no database, no clock. The door (`route.ts`) reads the desk, the attendance, the numbers; this says what each card means.
 *
 * «NEXT PULL» IS THE PULL ENGINE'S OWN ANSWER — `decidePull`, the function `center-pull.ts` asks — read for each agent at this minute, first choice only. Nothing here
 * re-decides an order of buckets. Whether that bucket has an order for her is the engine's question and is not asked: the card says where the next pull LOOKS first.
 *
 * ON DUTY = pressed «بداية الدوام» today and not ended it since — the same set the pull counts its rotations among (`checkedInToday`).
 */

const hhmm = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export interface StripInput {
  settings: CenterSettings;
  /** The desk in turn order. */
  desk: readonly CenterAgent[];
  onDutyIds: ReadonlySet<string>;
  /** The minute of the store's day. */
  minute: number;
  pairedIds: ReadonlySet<string>;
  /** Null: the viewer may not see numbers. */
  numbers: ReadonlyMap<string, { inHand: number; handLimit: number; pulled: number; confirmed: number }> | null;
}

/** confirmed ÷ pulled, whole percent. Null when nothing was pulled — never a made-up 0. */
export function confirmationRate(confirmed: number, pulled: number): number | null {
  return pulled > 0 ? Math.round((Math.min(confirmed, pulled) / pulled) * 100) : null;
}

function reasonOf(decision: PullDecision): NextPullReason {
  if (decision.choices[0]?.reason === 'FORCED_HOUR') return 'FORCED_HOUR';
  if (decision.newAhead === 'ALONE') return 'ALONE';
  if (decision.newAhead === 'EVERYBODY_FORCED') return 'EVERYBODY_FORCED';
  if (decision.newAhead === 'NEW_INTERRUPTS') return 'NEW_INTERRUPTS';
  return 'PULL_ORDER';
}

export function buildStrip(input: StripInput): StripAgent[] {
  const { settings, desk, onDutyIds, minute } = input;
  const onDuty = desk.filter((a) => onDutyIds.has(a.id));
  const manual = settings.mode === 'MANUAL';
  const decisions = new Map<string, PullDecision | null>(
    onDuty.map((a) => [a.id, manual ? null : decidePull(settings, { onDuty, puller: a, minute })])
  );
  // Somebody is on a forced hour while another is not: the second is «على الجديد».
  const someoneForced = [...decisions.values()].some((d) => d?.choices[0]?.reason === 'FORCED_HOUR');

  return desk.map((agent): StripAgent => {
    const duty = onDutyIds.has(agent.id);
    const decision = duty ? (decisions.get(agent.id) ?? null) : null;
    const base = { id: agent.id, name: agent.name, onDuty: duty, phonePaired: input.pairedIds.has(agent.id) };
    const figures = input.numbers?.get(agent.id) ?? { inHand: 0, handLimit: 0, pulled: 0, confirmed: 0 };
    const numbers: StripNumbers | null = input.numbers
      ? { ...figures, ratePercent: confirmationRate(figures.confirmed, figures.pulled) }
      : null;

    if (!duty) return { ...base, status: { kind: 'OFF_DUTY', until: null }, next: null, numbers };
    if (manual) return { ...base, status: { kind: 'BY_ORDER', until: null }, next: null, numbers };
    if (!decision) return { ...base, status: { kind: 'BY_ORDER', until: null }, next: { bucket: null, reason: 'TODAYS_ORDER' }, numbers };

    const first = decision.choices[0];
    const reason = reasonOf(decision);
    let kind: AgentStatusKind;
    let until: string | null = null;
    if (first.reason === 'FORCED_HOUR' && (first.bucket === 'NO_ANSWER_DUE' || first.bucket === 'WINBACK')) {
      kind = first.bucket === 'WINBACK' ? 'FORCED_WINBACK' : 'FORCED_NO_ANSWER';
      const slot = decision.forced.find((f) => (f.bucket === 'WINBACK' ? 'WINBACK' : 'NO_ANSWER_DUE') === first.bucket);
      until = slot ? hhmm(slot.to) : null;
    } else if (onDuty.length === 1) kind = 'ALONE_NEW_FIRST';
    else if (first.bucket === 'NEW' && someoneForced) kind = 'ON_NEW';
    else kind = 'BY_ORDER';

    return { ...base, status: { kind, until }, next: { bucket: first.bucket, reason }, numbers };
  });
}
