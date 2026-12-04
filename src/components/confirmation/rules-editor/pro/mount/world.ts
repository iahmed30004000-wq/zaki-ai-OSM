import type { DayTable } from '../../simple/views/day-table';
import type { CanvasWorld } from '../canvas/world';
import { NO_PEOPLE, type People } from '../panels';
import type { WorldAnswer } from './types';

/** The canvas's world out of the door's answer (the names are NOT part of it: a lane is named by `names`, which only a viewer with `users.view` ever receives). */
export const canvasWorldOf = (a: WorldAnswer): CanvasWorld => ({ seats: a.seats, base: a.base, queue: a.queue, runs: a.runs, counters: a.counters, startDate: a.startDate, timezone: a.timezone });

/** `seat id → name`, ONLY for a viewer who may read names; otherwise `undefined` and every lane says «الموظفة رقم N». */
export const namesOf = (a: WorldAnswer): Readonly<Record<string, string>> | undefined => (a.seesNames && a.names ? a.names : undefined);

/** The people the panels name: a seat's number always, her name and the roles' names only with `users.view`. */
export function peopleOf(a: WorldAnswer | null, day: DayTable | null, roles: readonly { value: string; labelAr: string }[]): People {
  if (!a) return NO_PEOPLE;
  const canReadNames = a.seesNames;
  const users = new Map(a.seats.map((s, i) => [s.id, { nameAr: canReadNames ? (a.names?.[s.id] ?? null) : null, seat: day?.seats.find((d) => d.id === s.id)?.turn ?? i + 1 }]));
  return { canReadNames, users, roles: new Map(canReadNames ? roles.map((r) => [r.value, r.labelAr]) : []) };
}
