import type { EngineDeskAgent } from '@/lib/confirmation-center/rules-engine/desk';
import type { QueueFacts } from '@/lib/confirmation-center/rules-engine/registry';
import type { AgentContext, RuleRun } from '@/lib/confirmation-center/rules-engine/resolve';
import type { GridBase } from '../geometry';

/**
 * `GET /api/settings/confirmation-center/rules-engine/world` (RE4f) — what the pro canvas needs about the desk and today. Seats are opaque ids with their hours, rest days, roles and today's shift lines; a
 * NAME is in `names` only when the viewer holds `users.view` (otherwise `names` is null). No order, customer name, phone or address is in it.
 */
export interface WorldAnswer {
  storeId: string;
  /** The viewer's own id — the key of her own workspaces in the browser. */
  viewerId: string;
  canEdit: boolean;
  seesNames: boolean;
  timezone: string;
  /** Today in the store's timezone (`YYYY-MM-DD`): the first day of the view. */
  startDate: string;
  nowMinute: number;
  seats: EngineDeskAgent[];
  names: Record<string, string> | null;
  base: GridBase;
  queue: QueueFacts;
  runs: Record<string, RuleRun>;
  counters: Record<string, AgentContext['counters']>;
}
