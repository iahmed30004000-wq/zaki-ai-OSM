import type { TurnSeat } from '@/lib/confirmation-center/turn-seats';
import type { DeskCard } from './types';

/**
 * THE TURNS AS THE OWNER MOVES THEM. Pure. A rule belongs to the SEAT: moving a seat moves its rules with it, changing who sits
 * in it changes nothing else, and turns are always renumbered 1…n in the order shown.
 */
export interface Turn {
  key: string;
  seat: TurnSeat | null;
  agent: DeskCard | null;
  /** The seat's place among the seats; whoever has no seat comes after them. */
  position: number;
}

const numbered = (seats: readonly TurnSeat[]): TurnSeat[] => seats.map((s, i) => ({ ...s, turn: i + 1 }));
const inOrder = (seats: readonly TurnSeat[]) => [...seats].sort((a, b) => a.turn - b.turn);

/** The seats in turn order, then whoever of the desk has none — the order the pull and the conflict check read. */
export function seatedDesk(desk: readonly DeskCard[], seats: readonly TurnSeat[]): Turn[] {
  const byId = new Map(desk.map((a) => [a.id, a]));
  const out: Turn[] = inOrder(seats).map((seat, position) => {
    const agent = seat.userId === null ? null : byId.get(seat.userId) ?? null;
    if (agent) byId.delete(agent.id);
    return { key: `seat-${seat.turn}`, seat, agent, position };
  });
  for (const agent of desk) if (byId.has(agent.id)) out.push({ key: `agent-${agent.id}`, seat: null, agent, position: out.length });
  return out;
}

export function moveSeat(seats: readonly TurnSeat[], turn: number, by: -1 | 1): TurnSeat[] {
  const list = inOrder(seats);
  const i = list.findIndex((s) => s.turn === turn);
  if (i < 0 || i + by < 0 || i + by >= list.length) return list;
  [list[i], list[i + by]] = [list[i + by], list[i]];
  return numbered(list);
}

export function patchSeat(seats: readonly TurnSeat[], turn: number, patch: Partial<Omit<TurnSeat, 'turn' | 'userId'>>): TurnSeat[] {
  return inOrder(seats).map((s) => (s.turn === turn ? { ...s, ...patch } : s));
}

/** Who sits in `turn` now. One person sits in one seat: if she sat elsewhere, that seat is left empty with its rules. */
export function sitIn(seats: readonly TurnSeat[], turn: number, userId: string | null): TurnSeat[] {
  return inOrder(seats).map((s) => (s.turn === turn ? { ...s, userId } : userId !== null && s.userId === userId ? { ...s, userId: null } : s));
}

export function addSeat(seats: readonly TurnSeat[], userId: string | null): TurnSeat[] {
  const list = numbered(inOrder(seats));
  return [...(userId === null ? list : list.map((s) => (s.userId === userId ? { ...s, userId: null } : s))), { turn: list.length + 1, userId, takesWinback: true, noAnswerHour: null, winbackHour: null }];
}

export function removeSeat(seats: readonly TurnSeat[], turn: number): TurnSeat[] {
  return numbered(inOrder(seats).filter((s) => s.turn !== turn));
}
