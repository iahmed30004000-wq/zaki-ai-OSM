/**
 * THE SHAPES OF THE ENGINE'S TWO READ-SIDE DOORS (RE3f) — one place, read by the client and the cards; the doors build them with `views.ts`. A person is an opaque id and a turn number
 * (a name only when the viewer may read names); no customer field exists in any of them.
 */
import type { CheckAnswer } from '@/lib/confirmation-center/rules-engine/views';
import type { DayTable } from './day-table';

export type { CheckAnswer, CheckBucket, WonBy } from '@/lib/confirmation-center/rules-engine/views';
export type { DayCell, DayRow, DaySeat, DayTable } from './day-table';

/** `GET …/rules-engine/day-table` */
export interface DayTableAnswer extends DayTable {
  storeId: string;
  engine: { enabled: boolean };
  pending: boolean;
  /** The table was built from an unsaved document (the live preview). */
  preview?: boolean;
  canEdit: boolean;
  /** The store-local minute of now, when the table is today's; `null` for another day. */
  nowMinute: number | null;
}

/** `GET …/rules-engine/check` */
export type CheckDoorAnswer = CheckAnswer;
