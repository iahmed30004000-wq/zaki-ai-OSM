'use client';

import React, { createContext, useContext } from 'react';

/**
 * IN WHICH ZONE A SCREEN'S «اليوم» AND «بكرة» ARE CUT (F-33 · A-115).
 *
 * The shell resolves the store and its country on the server (`requireShellContext`) and reads «يوم التقارير بتوقيت المتجر»
 * (`store-day-switch.ts`) in the same pass, so a screen knows its store's day without one more request. The value is the store's
 * `Country.timezone` when the switch is on, and null when it is off, unreadable, or outside the shell — and null is the line's old
 * derivation, the UTC date, exactly (`store-day.ts › todayKey` / `dayKeyAfter` / `monthKey`).
 */
const Ctx = createContext<string | null>(null);

export function StoreDayProvider({ zone, children }: { zone: string | null; children: React.ReactNode }) {
  return <Ctx.Provider value={zone}>{children}</Ctx.Provider>;
}

/** The store's zone for «اليوم» on a screen, or null — the old UTC date — when the switch is off or there is no shell. */
export function useStoreDayZone(): string | null {
  return useContext(Ctx);
}
