import type { Prisma } from '@prisma/client';
import type { db } from '../db';
import { hhmmToMinutes } from '../work-hours';
import type { CenterAgent } from './conflicts';

type Client = Prisma.TransactionClient | typeof db;

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE SEATS OF A STORE'S DESK — a turn, and the special rules of that turn (stage 1, part B; INERT: no pull, job or screen reads them yet).
 *
 * THE OWNER'S RULE: «القواعد للأدوار والترتيب، مش للأسماء»، وتبديل موظفة ما بيتطلب إعادة إدخال القواعد. So a rule is bound to the SEAT («الدور رقم 2»):
 * whether it takes winback, and its own no-answer and winback hours. Who sits in it today is one field of the seat: changing her changes nothing else, and an
 * empty seat keeps its rules for whoever sits next.
 *
 * ROWS OF THE SAME ENGINE, A FIFTH KIND (the prompt's risk 6: «per-agent rules are rows in THIS engine», never a second table). `AGENT_TURN` is deliberately NOT
 * in `CONFIRMATION_RULE_KINDS`: every read of that engine asks for its own kinds only, so the live rules page neither lists, stops nor resolves a seat, and the
 * pull cannot meet one. No migration: `kind` is a string and `payload` is JSON.
 *
 * NEVER DELETED: a change stops the store's active seat rows (`isActive: false`, `effectiveTo`) and writes new ones, so every earlier arrangement stays.
 *
 * Its hand limit is not here: «أرقام الموظفة» of the engine already sets one, for a named person, and is live.
 * ═══════════════════════════════════════════════════════════════════════
 */
export const TURN_SEAT_KIND = 'AGENT_TURN';

export const SEAT_RANGE = Object.freeze({ min: 1, max: 50 });

export interface TurnSeat {
  turn: number;
  /** Who sits in it now; null = empty, and its rules wait. */
  userId: string | null;
  takesWinback: boolean;
  /** The seat's own start of the forced slot, "HH:MM"; null = the rotation's. */
  noAnswerHour: string | null;
  winbackHour: string | null;
}

export type SeatsCheck = { ok: true; seats: TurnSeat[] } | { ok: false; field: string; errorAr: string };

const KEYS = ['turn', 'userId', 'takesWinback', 'noAnswerHour', 'winbackHour'] as const;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const hourOrNull = (v: unknown): v is string | null => v === null || (typeof v === 'string' && hhmmToMinutes(v) !== null);

/** One seat as sent or as stored: every field, and nothing beside them. */
export function seatOf(raw: unknown): TurnSeat | null {
  if (!isObject(raw) || Object.keys(raw).some((k) => !(KEYS as readonly string[]).includes(k)) || KEYS.some((k) => raw[k] === undefined)) return null;
  const { turn, userId, takesWinback, noAnswerHour, winbackHour } = raw;
  if (typeof turn !== 'number' || !Number.isInteger(turn) || turn < SEAT_RANGE.min || turn > SEAT_RANGE.max) return null;
  if (!(userId === null || (typeof userId === 'string' && userId.length > 0 && userId.length <= 64))) return null;
  if (typeof takesWinback !== 'boolean' || !hourOrNull(noAnswerHour) || !hourOrNull(winbackHour)) return null;
  return { turn, userId, takesWinback, noAnswerHour, winbackHour };
}

/** The whole arrangement of a store, or nothing: each turn once, each person in one seat. Answered in turn order. */
export function validateSeats(input: unknown): SeatsCheck {
  const fail = (field: string, errorAr: string): SeatsCheck => ({ ok: false, field, errorAr });
  if (!Array.isArray(input) || input.length > SEAT_RANGE.max) return fail('seats', `المقاعد قايمة، أكتر شي ${SEAT_RANGE.max}.`);
  const seats: TurnSeat[] = [];
  for (let i = 0; i < input.length; i++) {
    const seat = seatOf(input[i]);
    if (!seat) return fail(`seats.${i}`, 'كل مقعد بدو: رقم الدور، ومين قاعدة فيه (أو فاضي)، و«بتاخد استرجاع»، وساعة «لا رد» وساعة الاسترجاع الخاصة (أو فاضي).');
    seats.push(seat);
  }
  if (new Set(seats.map((s) => s.turn)).size !== seats.length) return fail('seats', 'رقم دور مكرّر.');
  const sitting = seats.map((s) => s.userId).filter((id): id is string => id !== null);
  if (new Set(sitting).size !== sitting.length) return fail('seats', 'نفس الموظفة بمقعدين.');
  return { ok: true, seats: seats.sort((a, b) => a.turn - b.turn) };
}

/**
 * THE DESK AS THE CONFLICT CHECK AND (LATER) THE PULL SEE IT: those who sit, in their seats' order and with their seats' rules; then whoever has no seat, in the
 * order the desk came in, taking winback and with no special hour — as today. A seat whose person is not on the desk is skipped: its rules act on nobody until
 * somebody sits in it.
 */
export function seatAgents(desk: readonly CenterAgent[], seats: readonly TurnSeat[]): CenterAgent[] {
  const byId = new Map(desk.map((a) => [a.id, a]));
  const seated: CenterAgent[] = [];
  for (const seat of [...seats].sort((a, b) => a.turn - b.turn)) {
    const agent = seat.userId === null ? undefined : byId.get(seat.userId);
    if (!agent) continue;
    byId.delete(agent.id);
    seated.push({
      ...agent,
      takesWinback: seat.takesWinback,
      noAnswerHour: seat.noAnswerHour === null ? null : hhmmToMinutes(seat.noAnswerHour),
      winbackHour: seat.winbackHour === null ? null : hhmmToMinutes(seat.winbackHour),
    });
  }
  return [...seated, ...desk.filter((a) => byId.has(a.id))];
}

/** The store's seats in force. A row this build cannot read is skipped — that seat falls back to «as today», never half of it. */
export async function readSeats(client: Client, companyId: string, storeId: string): Promise<TurnSeat[]> {
  const rows = await client.confirmationRule.findMany({
    where: { companyId, storeId, kind: TURN_SEAT_KIND, isActive: true },
    orderBy: { createdAt: 'asc' },
    take: SEAT_RANGE.max * 2,
    select: { payload: true },
  });
  const byTurn = new Map<number, TurnSeat>();
  for (const row of rows) {
    const seat = seatOf(row.payload);
    if (seat) byTurn.set(seat.turn, seat);
  }
  return [...byTurn.values()].sort((a, b) => a.turn - b.turn);
}

/** Replace the store's arrangement inside the caller's transaction: the old rows are stopped, never deleted. */
export async function writeSeats(
  tx: Prisma.TransactionClient,
  ask: { companyId: string; storeId: string; byUserId: string; seats: readonly TurnSeat[]; now: Date }
): Promise<void> {
  await tx.confirmationRule.updateMany({
    where: { companyId: ask.companyId, storeId: ask.storeId, kind: TURN_SEAT_KIND, isActive: true },
    data: { isActive: false, effectiveTo: ask.now },
  });
  if (ask.seats.length === 0) return;
  await tx.confirmationRule.createMany({
    data: ask.seats.map((seat) => ({
      companyId: ask.companyId,
      storeId: ask.storeId,
      name: `الدور رقم ${seat.turn}`,
      kind: TURN_SEAT_KIND,
      effectiveFrom: ask.now,
      payload: { ...seat },
      createdById: ask.byUserId,
    })),
  });
}
