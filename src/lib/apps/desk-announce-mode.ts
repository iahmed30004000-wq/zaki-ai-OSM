import type { AppEvent } from './events';

/**
 * THE WORDS OF «تسليم ومرتجع المكاتب: مين بيسمع؟» (F-20) — pure: no database, so the settings card and the undo's judgement read the
 * same three answers the server writes. The announcer itself is `desk-announce.ts`.
 */

export const DESK_ANNOUNCE_MODES = ['OFF', 'APPS', 'APPS_AND_CONVERSIONS'] as const;
export type DeskAnnounceMode = (typeof DESK_ANNOUNCE_MODES)[number];
export const DESK_ANNOUNCE_KEY = 'deskAnnouncements';

/** The owner's words for each answer — the screen draws these, the audit row names the code. */
export const DESK_ANNOUNCE_AR: Record<DeskAnnounceMode, string> = {
  OFF: 'ما حدا',
  APPS: 'التطبيقات بس',
  APPS_AND_CONVERSIONS: 'التطبيقات ومنصة الإعلانات',
};

/** A stored value as this build understands it — anything but one of the three words is OFF. */
export function parseDeskAnnounce(raw: unknown): DeskAnnounceMode {
  const mode = raw && typeof raw === 'object' ? (raw as { mode?: unknown }).mode : undefined;
  return typeof mode === 'string' && (DESK_ANNOUNCE_MODES as readonly string[]).includes(mode) ? (mode as DeskAnnounceMode) : 'OFF';
}

/** One parcel a desk moved: the status it had and the status the desk wrote — read inside the desk's own transaction. */
export interface DeskMove {
  orderId: string;
  from: string | null;
  to: string;
}

/** The order window's own table (`/api/orders/[id]/shipping`): which written status is which of the six. A partial delivery is none. */
export const DESK_EVENT_FOR: Partial<Record<string, AppEvent>> = {
  DELIVERED: 'order.delivered',
  RETURNED: 'order.returned',
};

/** Does this move announce anything? The window's rule: a status it names, and a status that changed. */
export const deskMoveAnnounces = (m: Pick<DeskMove, 'from' | 'to'>): boolean => !!DESK_EVENT_FOR[m.to] && m.from !== m.to;

