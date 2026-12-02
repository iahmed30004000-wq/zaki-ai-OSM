'use client';

import React from 'react';
import type { CenterConflict } from './types';
import type { TurnSeat } from '@/lib/confirmation-center/turn-seats';
import { EMPTY_SEAT, NOBODY_ON_DESK, NO_SEAT, SEATS_HINT, WHERE_DESK_IS_SET } from '@/components/confirmation/rules/AgentsColumn';
import { seatedDesk } from '@/components/confirmation/rules/seats-edit';
import type { DeskCard } from '@/components/confirmation/rules/types';
import { ReorderList, type ReorderItem } from './ReorderList';
import { RowConflicts } from './RowConflicts';
import { moveSeatTo } from './reorder';
import styles from './order.module.css';

/** Does the server's conflict name this person (her own, or between her and others)? */
export function namesAgent(c: Pick<CenterConflict, 'scope'>, agentId: string): boolean {
  const s = c.scope;
  return s.kind === 'AGENT' || s.kind === 'AGENT_SELF' ? s.agentId === agentId : s.kind === 'AGENTS' ? s.agentIds.includes(agentId) : false;
}

/**
 * «الأدوار وقواعد كل دور» — THE ORDER OF THE CYCLE, BY DRAG (RE3e): which role comes earlier and which later. A rule belongs to the SEAT, so moving a seat moves its rules with it and the
 * turns are renumbered 1…n in the order shown (`moveSeatTo`, the old «قدّم/أخّر» pressed as many times as it takes). It edits the SAME draft as the rest of the page (`draft.seats`), which
 * the one save door writes with the settings. Whoever has no seat is listed after the seats, with no grip: she is not in the cycle.
 * What the server's check refuses is drawn on the row of the person it names; a refusal that names nobody stands at the head of the list.
 */
export function RolesOrder({ desk, seats, canEdit, conflicts, onSeats }: { desk: DeskCard[]; seats: TurnSeat[]; canEdit: boolean; conflicts: readonly CenterConflict[]; onSeats: (seats: TurnSeat[]) => void }) {
  if (desk.length === 0 && seats.length === 0) {
    return (
      <div className={styles.root} data-roles-empty>
        <p className={styles.text}>{NOBODY_ON_DESK}</p>
        <p className={styles.note}>{WHERE_DESK_IS_SET}</p>
      </div>
    );
  }
  const turns = seatedDesk(desk, seats);
  const seated = turns.filter((t) => t.seat);
  const unseated = turns.filter((t) => !t.seat && t.agent);
  const ownTo = (agentId: string | null) => (agentId === null ? [] : conflicts.filter((c) => namesAgent(c, agentId)));
  // a refusal that names nobody, about the team or the forced hours (the plan's own are the plan's)
  const general = conflicts.filter((c) => c.scope.kind === 'GENERAL' && (c.section === 'team' || c.section === 'forced'));

  const items = seated.map<ReorderItem>(({ seat, agent }) => {
    const mine = ownTo(agent?.id ?? null);
    return {
      id: `seat-${seat!.turn}`,
      label: agent ? agent.name : `الدور ${seat!.turn}`,
      mark: { 'data-seat-user': seat!.userId ?? '', 'data-seat-turn': String(seat!.turn) },
      flagged: mine.length > 0,
      children: (
        <>
          <p className={styles.rowTitle}>{agent ? agent.name : EMPTY_SEAT}</p>
          <p className={styles.rowLine}>
            {[`الدور ${seat!.turn}`, agent ? (agent.checkedIn ? 'بالدوام هلق' : 'مش مسجّلة دوام اليوم') : null, agent && agent.roles.length ? agent.roles.join('، ') : null].filter(Boolean).join(' · ')}
          </p>
          <RowConflicts items={mine} />
        </>
      ),
    };
  });

  return (
    <div className={styles.root} data-roles>
      <p className={styles.note}>{SEATS_HINT}</p>
      <RowConflicts items={general} />
      <ReorderList canEdit={canEdit} items={items} onMove={(from, to) => onSeats(moveSeatTo(seats, from, to))} />
      {unseated.length > 0 && (
        <ul className={styles.unseated} data-order-unseated>
          {unseated.map(({ agent }) => (
            <li key={agent!.id} className={styles.unseatedRow}>
              {`${agent!.name} — ${NO_SEAT}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
