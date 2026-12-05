'use client';

import { useMemo } from 'react';
import { optionsOf, useEditorOptions } from '../../data';
import { useDayTable } from '../views/hooks';
import { seatLabel } from '../views/words';
import type { Who } from '../model';

/**
 * THE ROSTER RAIL'S PEOPLE (RE3d). The girls are the desk's seats as the day-table door answers them: an opaque id and a turn number, and a NAME only when the viewer holds `users.view`
 * (otherwise «الموظفة رقم N» — the same words as everywhere else in the editor). The roles are the store's job roles from the options door (a role names no person).
 * Nothing here reads, keeps or sends a customer; a person who is on a rule but no longer on the desk keeps her chip, named by what she is («خارج الطاولة»), never by a guess.
 */
export interface RosterEntry {
  /** Unique per person/role: the drag id and the React key. */
  key: string;
  who: Who;
  label: string;
}
export interface Roster {
  people: RosterEntry[];
  roles: RosterEntry[];
  /** `loading` while either door is on its way; the rail says so instead of showing an empty rail. */
  status: 'loading' | 'ready' | 'failed';
  /** The store's timezone, once the options door has answered (G23). */
  timezone?: string;
}

export const whoKey = (who: Who): string => (who.userId !== undefined ? `user:${who.userId}` : `role:${who.roleId}`);
export const GONE_PERSON_AR = 'موظفة خارج الطاولة';
export const GONE_ROLE_AR = 'دور غير فعّال';

export function rosterOf(seats: readonly { id: string; turn: number; nameAr: string | null }[], roles: readonly { value: string; labelAr: string }[], status: Roster['status'] = 'ready', timezone?: string): Roster {
  const people = seats.map((s): RosterEntry => ({ key: whoKey({ userId: s.id }), who: { userId: s.id }, label: seatLabel(s) }));
  const roleEntries = roles.map((r): RosterEntry => ({ key: whoKey({ roleId: r.value }), who: { roleId: r.value }, label: r.labelAr }));
  return { people, roles: roleEntries, status, ...(timezone ? { timezone } : {}) };
}

/** The label of anyone on a card — from the roster, or the honest «خارج الطاولة». */
export function labelOf(roster: Roster, who: Who): string {
  const found = [...roster.people, ...roster.roles].find((e) => e.key === whoKey(who));
  return found ? found.label : who.userId !== undefined ? GONE_PERSON_AR : GONE_ROLE_AR;
}

export function useRoster(): Roster {
  const day = useDayTable();
  const options = useEditorOptions();
  return useMemo(() => {
    const seats = day.state === 'ready' ? day.data.seats : [];
    const roles = options.state === 'ready' ? (optionsOf(options.data, 'agent.role')?.options ?? []) : [];
    const status = day.state === 'loading' || options.state === 'loading' ? 'loading' : day.state === 'failed' && options.state === 'failed' ? 'failed' : 'ready';
    return rosterOf(seats, roles, status, options.state === 'ready' ? options.data.timezone : undefined);
  }, [day, options]);
}
