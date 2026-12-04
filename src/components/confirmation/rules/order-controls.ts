import type React from 'react';
import type { TurnSeat } from '@/lib/confirmation-center/turn-seats';
import type { CenterConflict } from '@/lib/confirmation-center/conflicts';
import type { CenterSettings, NoAnswerPlan, PullBucket } from '@/lib/confirmation-center/settings-model';
import type { CenterView, DeskCard } from './types';

/**
 * THE THREE ORDERINGS OF THE CENTRE, AS RENDER PROPS (RE3p2). `RulesCenter` draws the old arrow-button controls unless it is given these: the new editor's shell gives them, and the
 * drag versions take the place of the arrow ones — same draft, same `onChange`, same save door, same sentences. With nothing given (the old page, `?classic=1`) the centre is exactly
 * what it was.
 */
export interface OrderControls {
  /** «ترتيب السحب» — takes the place of `PullOrderEditor`. */
  pull: (p: { settings: CenterSettings; canEdit: boolean; onChange: (pullOrder: PullBucket[] | null) => void }) => React.ReactNode;
  /** The order of the cycle — drawn on the roles card, and the card's own arrows («قدّم/أخّر») are not drawn. */
  roles: (p: { desk: DeskCard[]; seats: TurnSeat[]; canEdit: boolean; conflicts: readonly CenterConflict[]; onSeats: (seats: TurnSeat[]) => void }) => React.ReactNode;
  /** «خطة لا رد» — takes the place of `PlanEditor`. */
  plan: (p: { settings: CenterSettings; view: Pick<CenterView, 'ranges' | 'todayPlan'>; conflicts: readonly CenterConflict[]; canEdit: boolean; onChange: (plan: NoAnswerPlan | null) => void }) => React.ReactNode;
}

/**
 * THE EDITOR'S HONEST READ MODE (FIX-E C08). When the viewer lacks the key a reused card's door asks for, the editor's shell hands the centre a sentence to draw in the card's place, so the card
 * fires no request and never meets a 403. Each entry is present only for a viewer who lacks the key; with nothing given (the old page) every card is exactly what it was.
 */
export interface CardGates {
  /** «مين مربوطة بالقواعد» — takes the place of `DeskPeopleTable` (door needs `users.view`). */
  people?: React.ReactNode;
  /** «أدوار المتجر والمناوبات» — takes the place of `JobRolesSection` (door needs `users.view`). */
  roles?: React.ReactNode;
  /** «الاسترجاع» rules — takes the place of `WinbackRulesSection` (door needs `settings.view`). */
  winback?: React.ReactNode;
}
