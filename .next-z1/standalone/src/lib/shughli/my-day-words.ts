/**
 * «شغلي» — WHAT THE SERVER SAYS ABOUT HER DAY (`GET /api/confirmation/shughli`). Types only, with the one sentence that says how the rate is counted:
 * a file with no imports, so the desk's bundle can read it without dragging the database in.
 */

/** One of her two forced hours, as far as it can be said without the pull engine: her own seat's hour, «حسب الدور», or none. */
export type HerHour =
  | { kind: 'NONE' }
  | { kind: 'OWN'; from: string; to: string }
  | { kind: 'BY_TURN' }
  | { kind: 'NOT_TAKING' };

export interface MyDay {
  attendance: { state: 'IN' | 'OUT' | 'NONE'; since: string | null };
  /** Her own hours (her profile, else the country's); null when they could not be read. */
  workHours: { from: string; to: string; restToday: boolean } | null;
  /** Null when the store's centre settings could not be read: nothing is said rather than «ما في». */
  noAnswerHour: HerHour | null;
  winbackHour: HerHour | null;
  /** How this store hands out orders. Anything unreadable is «بالقواعد» — the pull stays on her screen. */
  mode: 'RULES' | 'MANUAL' | 'AI';
  manualSubMode: 'SUPERVISOR_ASSIGNS' | 'AGENTS_PICK';
  /** The third cap: her pulls in the rolling window against her pace. Null for somebody who does not pull. */
  pace: { used: number; perHour: number; windowMinutes: number } | null;
  today: {
    pulled: number;
    confirmed: number;
    /** Of the orders she pulled today, those she also confirmed today — the numerator of the rate. */
    confirmedOfPulled: number;
    noAnswer: number;
    postponed: number;
    cancelled: number;
    /** Whole percent, or null when she has pulled nothing today. */
    rate: number | null;
  };
  /** The orders in her hands that are a win-back — each gets the win-back card's slot. */
  winbackOrderIds: string[];
  /** «ليش وصلني», per order in her hands, in words. */
  why: Record<string, string>;
  /** The open orders on her private win-back list (a count; the list itself is its own screen and door). */
  winbackListCount: number;
}

/**
 * What the pull would give next, in the server's words — OPTIONAL on the queue's answer: the pull engine does not send it yet, and the screen computes
 * nothing of it. With it, the pull button says where the next order comes from; without it, the button says what it always said.
 */
export interface NextPull {
  label: string;
  forced: boolean;
  reason?: string;
}

/** Said under the numbers. The numerator is held to today's pulls, so the figure cannot pass 100%. */
export const RATE_FORMULA_AR = 'نسبة التأكيد = اللي أكّدتيه من سحبات اليوم ÷ سحبات اليوم';

/** The return rate the server sent (0–1), as the whole percent the card prints — a display rounding, the figure itself is the server's. */
export const returnPercent = (rate: number): number => Math.round(rate * 100);
