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
