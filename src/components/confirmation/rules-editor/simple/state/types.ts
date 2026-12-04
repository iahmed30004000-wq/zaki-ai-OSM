import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';

/**
 * WHAT THE ENGINE'S DOOR ANSWERS (`/api/settings/confirmation-center/rules-engine`, RE2a1) — the part the editor reads. Ids, enums and times: a rule holds no person and no customer.
 * Only the types live here; the door itself is `door.ts`.
 */
export type SaveWhen = 'NOW' | 'NEXT_WORK_START';

export interface EngineVersion {
  /** The index the door's revert takes. */
  version: number;
  document: EngineDocument;
  replacedAt: string;
  byUserId: string | null;
}

export interface EnginePending {
  document: EngineDocument;
  effectiveAt: string;
  byUserId: string | null;
  conflicts: EngineConflict[];
}

/** What is stored for the open store, as of the moment it was read. */
export interface EngineSnapshot {
  storeId: string;
  enabled: boolean;
  document: EngineDocument;
  conflicts: EngineConflict[];
  pending: EnginePending | null;
  previous: EngineVersion[];
  savedAt: string | null;
  unreadable: boolean;
  nextWorkStart: string;
  wired: string[];
}

export interface EngineAnswer {
  rulesEngine: EngineSnapshot;
  canEdit?: boolean;
  warnings?: EngineConflict[];
}

export interface CheckAnswer {
  conflicts: EngineConflict[];
  warnings: EngineConflict[];
}
