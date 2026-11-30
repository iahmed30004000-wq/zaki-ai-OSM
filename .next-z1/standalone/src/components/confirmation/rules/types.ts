import type { CenterConflict } from '@/lib/confirmation-center/conflicts';
import type { TodayTable } from '@/lib/confirmation-center/rules-view';
import type { CenterSettings, NoAnswerPlan } from '@/lib/confirmation-center/settings-model';
import type { TurnSeat } from '@/lib/confirmation-center/turn-seats';
import type { DeskNumbers } from '../DeskPersonCheck';

/** What the rules centre's doors answer. Types only: the screen imports no library that reads or decides. */

export interface DeskCard {
  id: string;
  name: string;
  /** Minutes of the store's day, from her own shift or the country's — changed on her page only. */
  workFrom: number;
  workTo: number;
  checkedIn: boolean;
  roles: string[];
  shiftsToday: { roleName: string; from: string; to: string }[];
  /** Her desk numbers and the rule each came from; null when the server could not read them. */
  numbers: DeskNumbers | null;
}

export interface CenterView {
  storeId: string;
  settings: CenterSettings;
  conflicts: CenterConflict[];
  pending: { settings: CenterSettings; effectiveAt: string; byUserId: string | null; conflicts: CenterConflict[] } | null;
  previous: { version: number; settings: CenterSettings; replacedAt: string; byUserId: string | null }[];
  savedAt: string | null;
  byUserId: string | null;
  unreadable: boolean;
  today: CenterSettings;
  ranges: {
    planAttempts: { min: number; max: number };
    planDay: { min: number; max: number };
    minGapMinutes: { min: number; max: number };
    afterMinutes: { min: number; max: number };
    slotMinutes: { min: number; max: number };
    agentsAtOnce: { min: number; max: number };
  };
  nextWorkStart: string;
  seats: TurnSeat[];
  desk: DeskCard[];
  todayTable: TodayTable;
  /** Today's live no-answer schedule written as a plan — where the builder starts. */
  todayPlan: NoAnswerPlan;
  /** Names of the people the versions mention; empty without «عرض الموظفين». */
  names: Record<string, string>;
  /** Grants that contradict each other («تعديل» without «عرض»), said beside the rules. */
  grantNotices: CenterConflict[];
  modeSince: string | null;
}

export interface CenterAnswer {
  confirmationCenter: CenterView;
  canEdit?: boolean;
  canSwitchMode?: boolean;
}

export interface CheckAnswer {
  conflicts: CenterConflict[];
  todayTable: TodayTable;
}

export interface Draft {
  settings: CenterSettings;
  seats: TurnSeat[];
}
