/**
 * THE TYPE OF EVERY CARD ON «طلباتي» (the owner, 2/12): «جديد» · «مؤجل» + the date · «لا رد» + «محاولة N من M» · «متابعة» · «استرجاع». Decided here, on the server's rows —
 * the screen draws what it is told and picks only the colour. Pure: the screen imports its types alone.
 */

export type TypeKey = 'NEW' | 'POSTPONED' | 'NO_ANSWER' | 'FOLLOW_UP' | 'WINBACK' | 'RETURN' | 'CALLBACK';

export interface TypeBadgeData {
  key: TypeKey;
  label: string;
  /** What follows the name: the date, or the attempt. */
  detail?: string;
}

export interface WinbackCardData {
  old: {
    number: string; pieces: number; total: number; currency: string; how: string; reasonAr: string; lostAt: string | null;
    /** Who closed it (an agent's name), when a status line says; card v2 Part 4. */
    lostBy?: string | null;
    /** The parcel shipped and came back. */
    returned?: boolean;
    /** The courier it came back from, and the reason the record gives; only for a returned parcel. */
    courier?: string | null;
    courierSaid?: string | null;
    /** The returned goods are counted back into stock. */
    backOnShelf?: boolean;
  } | null;
  offer: { pieces: number; total: number; currency: string };
  /** The 1 / 3 prices, from the server; null where the switch is not a way to price this order. */
  options: { one: number; three: number } | null;
  /** Priced on the product's offers: she picks on «كرت طلب الاسترجاع», which this card carries. */
  offersCard: boolean;
  opener: string;
}

export interface WinbackDeskFacts {
  /** Null while «the win-back on the same card» is switched off: the card keeps its type, and says nothing more, as before. */
  card: WinbackCardData | null;
}

export function typeBadgeOf(
  o: { confirmationStatus: string; postponedUntil?: Date | null; nextFollowUpAt?: Date | null },
  ask: {
    winback: boolean;
    noAnswers: number;
    attemptWords: string;
    timeZone: string;
    /** Card v2 (Part 4): the win-back is a parcel that came back, not an order that was cancelled. */
    returned?: boolean;
    /** The customer rang us and she took the order through «الزبون على الخط»: it replaces the case badge for that hold. */
    callback?: boolean;
    /** The instant, to say «حان موعده» once a date has come. */
    now?: Date;
  }
): TypeBadgeData {
  if (ask.callback) return { key: 'CALLBACK', label: 'الزبون رجع رن' };
  if (ask.winback) return ask.returned ? { key: 'RETURN', label: 'مرتجع', detail: 'رجع من الشركة' } : { key: 'WINBACK', label: 'استرجاع', detail: 'كان ملغى' };
  if (o.confirmationStatus === 'POSTPONED') {
    const at = o.postponedUntil ?? o.nextFollowUpAt ?? null;
    const due = !!at && !!ask.now && at.getTime() <= ask.now.getTime();
    return { key: 'POSTPONED', label: 'مؤجل', ...(due ? { detail: 'حان موعده' } : at ? { detail: dayOf(at, ask.timeZone) } : {}) };
  }
  if (o.confirmationStatus === 'FOLLOW_UP_REQUIRED') return { key: 'FOLLOW_UP', label: 'متابعة' };
  if (o.confirmationStatus === 'NO_ANSWER' || ask.noAnswers > 0) return { key: 'NO_ANSWER', label: 'لا رد', detail: ask.attemptWords };
  return { key: 'NEW', label: 'جديد' };
}

/** Day and month on the store's clock, Western digits; a broken zone reads as UTC. */
function dayOf(at: Date, timeZone: string): string {
  const options = { day: 'numeric', month: 'numeric' } as const;
  try {
    return new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(at);
  } catch {
    return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(at);
  }
}
