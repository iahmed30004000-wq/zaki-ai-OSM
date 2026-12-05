/**
 * ═══════════════════════════════════════════════════════════════════════
 * SEVEN SYNTHETIC DAYS OF A CONFIRMATION DESK (test support only — nothing in the app imports it).
 *
 * Arrivals, shifts, what each agent does with an order and how each call ends are all fixed here, from a seeded generator and from the order's own number. The
 * ONLY thing this file does not decide is who gets which order and when an order leaves a hand: that is asked of the two real doors it is handed — the pull
 * (`POST /api/confirmation/pull`) and the call log (`POST /api/orders/[id]/contact-attempts`). What they answer is written into a transcript, one line a step.
 *
 * SHAPED LIKE THE LIVE RULES, WITH STAND-INS: «إثبات المكالمات وجدول المحاولات» on, «أولوية الطابور» on with the two modes 10–12 and 12–16, the base numbers
 * (hand 3, idle 20, fresh 15), the pace of 40, one ROUTING rule in force 15:00–17:00 bound to a job role (everyone after 120 working minutes when none of the
 * role can pull) and one stopped. No production data, and no person: the four agents are «ألف» «باء» «جيم» «دال».
 *
 * A decision the confirmation door would write (a yes, a no, a date) is written here as that door writes it, and a dated order leaves her hand through the
 * engine's own `returnToThePool`; the call itself always goes through the real call door first.
 * ═══════════════════════════════════════════════════════════════════════
 */
import { zonedParts, zonedTimeToInstant } from '../../business-calendar';
import { CONFIRMATION_RULE_DEFAULT } from '../../confirmation-rule-settings';
import { returnToThePool } from '../../confirmation-queue';
import { DATE_RETURNED_REASON } from '../../no-answer-returns';
import { CENTER_SETTINGS_TODAY } from '../settings-model';
import type { MemoryDb, Row } from './memory-db';

export const TZ = 'Asia/Damascus';
export const COUNTRY = { timezone: TZ, workHoursStart: '10:00', workHoursEnd: '22:00', weekendDays: [5], code: 'SY', allowNegativeStock: false };
const SWITCHED_ON = '2026-11-17T10:12:10.952Z';

/** Day 1 is Sunday 22 November 2026; day 6 is the Friday (the country's rest day). */
export const at = (day: number, hour: number, minute = 0, second = 0): Date => new Date(zonedTimeToInstant(TZ, 2026, 11, 21 + day, hour, minute).getTime() + second * 1000);

export const AGENTS = ['ألف', 'باء', 'جيم', 'دال'] as const;
export type AgentId = (typeof AGENTS)[number];
export const SUPERVISOR = 'مشرفة';
/** The job role the routing rule is bound to. */
export const ROLE_MEMBERS: readonly AgentId[] = ['ألف', 'باء'];
/** The day nobody of the role can pull from 14:00 on: the routing rule's fallback. */
export const ROLE_AWAY_DAY = 4;

/** Her shifts, day by day: [from hour, from minute, to hour, to minute] or null. */
type Shift = readonly [number, number, number, number] | null;
const SHIFTS: Record<AgentId, readonly Shift[]> = {
  ألف: [[10, 0, 17, 0], [10, 0, 17, 0], [10, 0, 17, 0], [10, 0, 13, 40], [10, 0, 17, 0], null, [10, 0, 17, 0]],
  باء: [[13, 0, 21, 0], [13, 0, 21, 0], [13, 0, 21, 0], null, [12, 0, 19, 0], null, [13, 0, 21, 0]],
  جيم: [[10, 0, 18, 0], [10, 0, 18, 0], [9, 30, 17, 0], [10, 0, 18, 0], [10, 0, 18, 0], [11, 0, 15, 0], [10, 0, 18, 0]],
  دال: [[15, 0, 22, 0], [15, 0, 22, 0], [15, 0, 22, 0], [14, 0, 22, 0], [15, 0, 22, 0], [15, 0, 20, 0], null],
};

/** May the roster count her at this instant — asked by the routing rules and the returning-customer hold. Not her check-in: her account and its key. */
export function canPullAt(agent: string, now: Date): boolean {
  if (!(AGENTS as readonly string[]).includes(agent)) return false;
  const away = now >= at(ROLE_AWAY_DAY, 14) && now < at(ROLE_AWAY_DAY + 1, 0);
  return !(away && (ROLE_MEMBERS as readonly string[]).includes(agent));
}

/** The settings a variant of the week may move — every one is a row the engine reads, never a line of the engine. */
export interface WeekRules {
  cadence: boolean;
  queuePriority: boolean;
  queueModes: { nightFrom: number; nightTo: number; peakFrom: number; peakTo: number };
  routingRuleOn: boolean;
  /** An EMPLOYEE_NUMBERS rule for everyone; null = the base numbers, as live. */
  hand: number | null;
  /** The store's centre document is saved, holding exactly today's values (the new flow off). */
  centerSaved: boolean;
}

export const LIVE_RULES: WeekRules = {
  cadence: true,
  queuePriority: true,
  queueModes: { nightFrom: 10, nightTo: 12, peakFrom: 12, peakTo: 16 },
  routingRuleOn: true,
  hand: null,
  centerSaved: false,
};

export function seed(mem: MemoryDb, ids: { companyId: string; storeId: string }, rules: WeekRules = LIVE_RULES): void {
  const { companyId, storeId } = ids;
  mem.insert('company', {
    id: companyId,
    settings: JSON.stringify({
      ...(rules.cadence ? { callProofAndCadence: { enabled: true, enabledAt: SWITCHED_ON } } : {}),
      ...(rules.queuePriority ? { queuePriority: { enabled: true, enabledAt: SWITCHED_ON } } : {}),
      queueModes: rules.queueModes,
      // The golden is main's week as recorded: the fresh age is PINNED to the 15 minutes it was recorded with (the owner's saved number; the default is 120 since the one definition).
      confirmationRule: { v: 1, current: { ...CONFIRMATION_RULE_DEFAULT, freshMinutes: 15 }, effectiveAt: SWITCHED_ON, savedAt: SWITCHED_ON, byUserId: null, previous: [] },
      ...(rules.centerSaved
        ? { confirmationCenter: { v: 1, stores: { [storeId]: { v: 1, current: CENTER_SETTINGS_TODAY, effectiveAt: SWITCHED_ON, savedAt: SWITCHED_ON, byUserId: null, previous: [] } } } }
        : {}),
    }),
  });
  for (const id of [...AGENTS, SUPERVISOR]) mem.insert('user', { id, companyId, name: id, role: 'CONFIRMATION_AGENT', status: 'ACTIVE' });
  mem.insert('confirmationJobRole', { id: 'desk-role', companyId, name: 'مكتب', isActive: true });
  for (const userId of ROLE_MEMBERS) mem.insert('confirmationJobRoleMember', { companyId, roleId: 'desk-role', userId });
  const routing = (id: string, isActive: boolean, createdAt: Date) =>
    mem.insert('confirmationRule', {
      id,
      companyId,
      storeId,
      name: 'مكتب 15–17',
      kind: 'ROUTING',
      userIds: null,
      jobRoleIds: ['desk-role'],
      hoursFrom: '15:00',
      hoursTo: '17:00',
      effectiveFrom: createdAt,
      isActive,
      // The legacy names stay on the row and must not be read while it names a role: «جيم» here would open the window to her.
      payload: { toUserIds: ['جيم'], fallbackMinutes: 120 },
      createdAt,
    });
  routing('r-live', rules.routingRuleOn, new Date('2026-11-20T07:00:00.000Z'));
  routing('r-stopped', false, new Date('2026-11-19T07:00:00.000Z'));
  if (rules.hand !== null) {
    mem.insert('confirmationRule', {
      id: 'r-hand', companyId, storeId, name: 'حد اليد', kind: 'EMPLOYEE_NUMBERS', effectiveFrom: new Date('2026-11-20T07:00:00.000Z'), isActive: true,
      payload: { hand: rules.hand }, createdAt: new Date('2026-11-20T07:00:00.000Z'),
    });
  }
}

/** mulberry32 — a small seeded generator, so the week is the same on every machine. */
function generator(start: number) {
  let a = start >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number in [0, 1) that belongs to these words alone — what happens on an order never depends on who rolled before. */
function roll(...words: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of words.join('|')) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return generator(h)();
}
const between = (r: number, lo: number, hi: number) => lo + Math.floor(r * (hi - lo + 1));

interface Arrival {
  n: number;
  at: Date;
  customer: string;
}

/** The week's arrivals, drawn before anything happens: more in the 12–16 peak, a pile overnight, some customers ordering twice. */
function arrivals(): Arrival[] {
  const random = generator(20261122);
  /** [from hour, to hour, how many a day]. */
  const waves: readonly (readonly [number, number, number])[] = [[0, 9, 9], [9, 10, 3], [10, 12, 7], [12, 16, 17], [16, 22, 14], [22, 24, 3]];
  const times: number[] = [];
  for (let day = 1; day <= 7; day++) {
    for (const [from, to, count] of waves) {
      for (let i = 0; i < count; i++) times.push(at(day, from).getTime() + Math.floor(random() * (to - from) * 3600) * 1000 + times.length + 1);
    }
  }
  times.sort((a, b) => a - b);
  const out: Arrival[] = [];
  times.forEach((t, i) => {
    const kind = random();
    const old = out.filter((a) => t - a.at.getTime() > 3 * 3_600_000);
    // The same customer a minute after (a twin), or one who ordered hours before (a returning one).
    const customer = i > 0 && kind < 0.07 ? out[i - 1].customer : kind < 0.19 && old.length > 0 ? old[Math.floor(random() * old.length)].customer : `زبون-${i + 1}`;
    out.push({ n: i + 1, at: new Date(t), customer });
  });
  return out;
}

export interface Answer {
  status: number;
  body: Row;
}

/** The two real doors, as one agent presses them. */
export interface Doors {
  pull(agent: string, now: Date): Promise<Answer>;
  contact(agent: string, orderId: string, body: Row, now: Date): Promise<Answer>;
}

export interface WeekRun {
  transcript: string[];
  /** How often each thing happened — what makes the golden worth something. */
  counts: Record<string, number>;
  /** The most open orders any agent held right after a pull. */
  mostInHand: number;
  /** Pulls inside 15:00–17:00 by somebody outside the role: while the role could pull, and while it could not. */
  routedWhileStaffed: string[];
  routedFallback: number;
}

const OPEN = ['NEW', 'IN_PROGRESS', 'NO_ANSWER', 'FOLLOW_UP_REQUIRED', 'POSTPONED'];
const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export async function runWeek(
  mem: MemoryDb,
  doors: Doors,
  ids: { companyId: string; storeId: string },
  setNow: (now: Date) => void,
  /** Asked with each line as it is written: true ends the week there (for a run that only has to show it parted from another). */
  enough: (line: string) => boolean = () => false
): Promise<WeekRun> {
  const { companyId, storeId } = ids;
  const run: WeekRun = { transcript: [], counts: {}, mostInHand: 0, routedWhileStaffed: [], routedFallback: 0 };
  const count = (what: string) => (run.counts[what] = (run.counts[what] ?? 0) + 1);
  const when = (d: Date) => {
    const p = zonedParts(d, TZ);
    const seconds = new Date(d).getUTCSeconds();
    return `D${p.day - 21} ${pad(p.hour)}:${pad(p.minute)}:${pad(seconds)}`;
  };
  const say = (now: Date, line: string) => run.transcript.push(`${when(now)} ${line}`);
  const numberOf = (orderId: string) => mem.row('order', orderId).orderNumber as string;

  /* ── the clock: a queue of what happens next; two things at one instant happen in the order they were planned ── */
  let planned = 0;
  const queue: { t: number; seq: number; run: (now: Date) => Promise<void> }[] = [];
  const plan = (t: number, fn: (now: Date) => Promise<void>) => {
    const item = { t, seq: ++planned, run: fn };
    let i = queue.length;
    while (i > 0 && (queue[i - 1].t > item.t || (queue[i - 1].t === item.t && queue[i - 1].seq > item.seq))) i--;
    queue.splice(i, 0, item);
  };
  const later = (now: Date, seconds: number, fn: (now: Date) => Promise<void>) => plan(now.getTime() + seconds * 1000, fn);

  for (const arrival of arrivals()) {
    plan(arrival.at.getTime(), async (now) => {
      count('arrival');
      mem.insert('order', {
        id: `o${arrival.n}`,
        orderNumber: `#${pad(arrival.n, 3)}`,
        companyId,
        storeId,
        customerId: arrival.customer,
        productId: arrival.n % 3 === 0 ? 'p2' : 'p1',
        createdAt: now,
        totalAmount: 0,
        currency: 'SYP',
        regionId: 'region',
      });
    });
  }

  /** How many times a thing was already done to an order — part of the key of its next roll. */
  const times = new Map<string, number>();
  const nth = (key: string) => {
    const n = (times.get(key) ?? 0) + 1;
    times.set(key, n);
    return n;
  };

  const inHand = (agent: string) =>
    mem
      .rows('order')
      .filter((o) => o.claimedById === agent && OPEN.includes(o.confirmationStatus))
      .sort((a, b) => a.claimedAt.getTime() - b.claimedAt.getTime() || a.orderNumber.localeCompare(b.orderNumber));

  async function call(agent: string, orderId: string, body: Row, now: Date): Promise<Answer> {
    setNow(now);
    const answer = await doors.contact(agent, orderId, body, now);
    if (answer.status !== 200) {
      count(`call-refused:${answer.body.code ?? answer.status}`);
      say(now, `${agent} ${numberOf(orderId)} ${body.result} refused ${answer.body.code ?? answer.status}`);
    }
    return answer;
  }

  /** How a call that reached its end is decided — by the order's number and how many outcomes it already had. */
  function outcomeOf(orderId: string): string {
    const r = roll('outcome', orderId, nth(`outcome:${orderId}`));
    const table: readonly (readonly [string, number])[] = [
      ['NO_ANSWER', 0.44], ['BUSY', 0.51], ['CONFIRM', 0.71], ['REJECT', 0.77], ['POSTPONE', 0.89], ['FOLLOW_UP', 0.95], ['UNDECIDED', 1],
    ];
    return table.find(([, upTo]) => r < upTo)![0];
  }

  /** A date the customer asked for: a few hours, tomorrow or the day after — inside the day's work, to the second. */
  function askedDate(orderId: string, now: Date): Date {
    const r = roll('date', orderId, now.getTime());
    const hours = r < 0.5 ? between(r * 2, 1, 4) : between((r - 0.5) * 2, 18, 40);
    return new Date(now.getTime() + hours * 3_600_000 + Number(orderId.slice(1)) * 1000);
  }

  async function finish(agent: string, orderId: string, outcome: string, now: Date): Promise<void> {
    const dated = outcome === 'POSTPONE' || outcome === 'FOLLOW_UP' ? askedDate(orderId, now) : null;
    const result = outcome === 'NO_ANSWER' || outcome === 'BUSY' ? outcome : outcome === 'FOLLOW_UP' ? 'CALLBACK_REQUESTED' : 'ANSWERED';
    const answer = await call(agent, orderId, { contactMethod: 'PHONE', result, ...(dated ? { nextFollowUpAt: dated.toISOString() } : {}) }, now);
    if (answer.status !== 200) return;
    count(`outcome:${outcome}`);
    const order = mem.row('order', orderId);
    let said = outcome;
    if (answer.body.cadence) {
      const c = answer.body.cadence as { attempt: number; of: number; counted: boolean; dueAt: string | null };
      said += ` ${c.attempt}/${c.of}${c.counted ? '' : ' not-counted'}${c.dueAt ? ` due ${when(new Date(c.dueAt))}` : ''}`;
    }
    if (answer.body.returnedToQueue) said += ' returned';
    if (answer.body.autoClosed) {
      count('auto-closed');
      said += ' CLOSED';
    }
    if (outcome === 'CONFIRM') mem.write('order', order, { confirmationStatus: 'CONFIRMED', status: 'CONFIRMED', confirmedById: agent });
    if (outcome === 'REJECT') mem.write('order', order, { confirmationStatus: 'REJECTED', status: 'REJECTED' });
    if (dated) {
      const status = outcome === 'POSTPONE' ? 'POSTPONED' : 'FOLLOW_UP_REQUIRED';
      mem.write('order', order, { confirmationStatus: status, nextFollowUpAt: dated, ...(outcome === 'POSTPONE' ? { postponedUntil: dated } : {}) });
      const gone = await returnToThePool(mem.client as never, { companyId, orderId, holderId: agent, reason: DATE_RETURNED_REASON });
      said += ` until ${when(dated)}${gone ? ' returned' : ''}`;
    }
    say(now, `${agent} ${numberOf(orderId)} ${said}`);
  }

  /** «اتصال», then the end of the call — more than thirty seconds later, as the proof asks. */
  function work(agent: string, orderId: string, now: Date, then: (end: Date) => void, quick = false): void {
    const r = roll('work', orderId, now.getTime());
    later(now, quick ? 3 : between(r, 15, 80), async (press) => {
      const opened = await call(agent, orderId, { contactMethod: 'PHONE', result: 'OPENED' }, press);
      if (opened.status !== 200) return then(press);
      later(press, quick ? 32 : between(roll('talk', orderId, press.getTime()), 34, 150), async (end) => {
        await finish(agent, orderId, quick ? 'NO_ANSWER' : outcomeOf(orderId), end);
        then(end);
      });
    });
  }

  /** One stretch of one day in which an agent clears the queue call after call: the pace of the pull. */
  const rushing = (agent: string, now: Date) => agent === 'جيم' && now >= at(7, 10) && now < at(7, 11, 30);

  function turns(agent: AgentId, end: Date) {
    const next = (now: Date, seconds: number) => {
      if (now.getTime() + seconds * 1000 < end.getTime()) later(now, seconds, press);
    };
    const pause = (now: Date) => next(now, rushing(agent, now) ? 4 : between(roll('pause', agent, now.getTime()), 90, 560));

    async function press(now: Date): Promise<void> {
      setNow(now);
      const marks = { history: mem.rows('orderClaimHistory').length, activity: mem.rows('orderActivity').length };
      const answer = await doors.pull(agent, now);
      /* what the pull did besides: the releases it ran first, and the holds it wrote */
      const side: string[] = [];
      for (const line of mem.rows('orderClaimHistory').slice(marks.history)) {
        if (line.action !== 'RELEASED') continue;
        count(`release:${line.reason}`);
        side.push(`    released ${numberOf(line.orderId)} from ${line.userId} ${line.reason}`);
      }
      for (const line of mem.rows('orderActivity').slice(marks.activity)) {
        count(`hold:${line.action}`);
        side.push(`    held ${numberOf(line.orderId)} for ${JSON.parse(line.metadata).agentId} ${line.action}`);
      }
      const routedHours = now >= at(zonedParts(now, TZ).day - 21, 15) && now < at(zonedParts(now, TZ).day - 21, 17);
      const outsider = !(ROLE_MEMBERS as readonly string[]).includes(agent);
      const roleCanPull = ROLE_MEMBERS.some((m) => canPullAt(m, now));

      if (answer.status === 201) {
        const orderId = (answer.body.order as Row).id as string;
        const line = mem.rows('orderClaimHistory').slice(marks.history).filter((h) => h.action === 'CLAIMED' && h.userId === agent);
        const meta = JSON.parse(line[line.length - 1].metadata) as { why: string; lane?: string; forced?: boolean };
        count('pull');
        count(`step:${meta.why}`);
        run.mostInHand = Math.max(run.mostInHand, inHand(agent).length);
        if (routedHours && outsider && meta.why !== 'HELD_FOR_HER') {
          if (roleCanPull) run.routedWhileStaffed.push(`${when(now)} ${agent} ${numberOf(orderId)} ${meta.why}`);
          else run.routedFallback++;
        }
        say(now, `${agent} pull → ${numberOf(orderId)} ${meta.why}${meta.lane ? ` ${meta.lane}` : ''}${meta.forced ? ' forced' : ''}`);
        run.transcript.push(...side);

        const habit = rushing(agent, now) ? 0 : roll('habit', orderId, now.getTime());
        if (habit < 0.8) return work(agent, orderId, now, pause, rushing(agent, now));
        // She keeps it after «اتصال» — the way three orders pile up in a hand.
        if (habit < 0.9) {
          return later(now, 25, async (t) => {
            await call(agent, orderId, { contactMethod: 'PHONE', result: 'OPENED' }, t);
            pause(t);
          });
        }
        // She presses «اسحب» again before touching it.
        if (habit < 0.96) return next(now, between(roll('again', orderId), 20, 90));
        // She walks away with it untouched.
        return next(now, between(roll('away', orderId), 40, 75) * 60);
      }

      const code = (answer.body.code as string) ?? String(answer.status);
      count(`refused:${code}`);
      const routedEmpty = code === 'QUEUE_EMPTY' && String(answer.body.error).includes('قاعدة توزيع');
      if (routedEmpty) count('refused:ROUTED_EMPTY');
      // An empty answer is said once until her answer changes, so the transcript stays readable.
      const said = `${agent} pull refused ${routedEmpty ? 'ROUTED_EMPTY' : code}${answer.body.orderNumber ? ` ${answer.body.orderNumber}` : ''}`;
      say(now, said);
      run.transcript.push(...side);

      if (code === 'UNTOUCHED_ORDER') return work(agent, answer.body.orderId as string, now, pause);
      const held = inHand(agent);
      if (held.length > 0) return work(agent, held[0].id, now, pause);
      next(now, code === 'PULL_TOO_FAST' ? 600 : between(roll('wait', agent, now.getTime()), 420, 900));
    }
    return press;
  }

  for (const agent of AGENTS) {
    SHIFTS[agent].forEach((shift, i) => {
      if (!shift) return;
      const start = at(i + 1, shift[0], shift[1], AGENTS.indexOf(agent) * 7);
      const end = at(i + 1, shift[2], shift[3]);
      plan(start.getTime(), async (now) => {
        setNow(now);
        mem.insert('attendanceMark', { companyId, userId: agent, kind: 'CHECK_IN', at: now });
        count('check-in');
        say(now, `${agent} بداية الدوام`);
        later(now, 45 + AGENTS.indexOf(agent) * 30, turns(agent, end));
      });
      plan(end.getTime(), async (now) => {
        mem.insert('attendanceMark', { companyId, userId: agent, kind: 'CHECK_OUT', at: now });
        say(now, `${agent} نهاية الدوام`);
      });
    });
  }

  /* The supervisor works two postponed orders whose day came, without pulling them: one message, one call that reaches nobody. */
  for (let day = 1; day <= 7; day++) {
    for (const [hour, minute, result] of [[11, 6, 'MESSAGE_SENT'], [13, 36, 'NO_ANSWER'], [17, 36, 'MESSAGE_SENT'], [19, 36, 'MESSAGE_SENT']] as const) {
      plan(at(day, hour, minute, 11).getTime(), async (now) => {
        const waiting = mem
          .rows('order')
          .filter((o) => o.confirmationStatus === 'POSTPONED' && o.claimedById === null && o.postponedUntil !== null && o.postponedUntil <= now)
          .sort((a, b) => a.orderNumber.localeCompare(b.orderNumber));
        for (const order of waiting.slice(0, 2)) {
          if (result === 'NO_ANSWER') {
            await call(SUPERVISOR, order.id, { contactMethod: 'PHONE', result: 'OPENED' }, new Date(now.getTime() - 40_000));
          }
          const answer = await call(SUPERVISOR, order.id, { contactMethod: result === 'MESSAGE_SENT' ? 'WHATSAPP' : 'PHONE', result }, now);
          if (answer.status === 200) say(now, `${SUPERVISOR} ${order.orderNumber} ${result}`);
        }
      });
    }
  }

  let heard = 0;
  while (queue.length > 0) {
    const item = queue.shift()!;
    const now = new Date(item.t);
    setNow(now);
    await item.run(now);
    while (heard < run.transcript.length) if (enough(run.transcript[heard++])) return run;
  }

  /* the week's last word: where every order ended */
  const ends: Record<string, number> = {};
  for (const o of mem.rows('order')) {
    const key = `${o.confirmationStatus}${o.claimedById ? ' held' : o.assignedToId ? ' named' : ''}`;
    ends[key] = (ends[key] ?? 0) + 1;
  }
  run.transcript.push(`END ${Object.keys(ends).sort().map((k) => `${k}=${ends[k]}`).join(' · ')}`);
  return run;
}

/** What a played week hands back — the transcript, the counts and the extremes the checks read. */
export type PlayedWeek = Awaited<ReturnType<typeof runWeek>>;
