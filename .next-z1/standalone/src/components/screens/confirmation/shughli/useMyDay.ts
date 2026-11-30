'use client';

import { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import type { MyDay } from '@/lib/shughli/my-day-words';

/** With nothing changed in her hands, her day is read again only this often. */
export const MY_DAY_EVERY_MS = 2 * 60_000;

/** What of the desk's answer changes her day: the orders in her hands, her confirmations, and — failing that — the time. No second poller. */
export function myDayVersion(desk: { work: { id: string }[]; noAnswer: { id: string }[]; confirmed: { total: number }; serverNow: string }): string {
  const hand = (list: { id: string }[]) => list.map((o) => o.id).join(',');
  const slot = Math.floor((Date.parse(desk.serverNow) || 0) / MY_DAY_EVERY_MS);
  return `${hand(desk.work)}|${hand(desk.noAnswer)}|${desk.confirmed.total}|${slot}`;
}

/** HER DAY, READ AGAIN WHEN `version` CHANGES. A read that fails leaves what was there: the header and the numbers are never a reason for the desk to stop. */
export function useMyDay(version: string): MyDay | null {
  const [day, setDay] = useState<MyDay | null>(null);
  useEffect(() => {
    let live = true;
    apiJson<MyDay>('/api/confirmation/shughli')
      .then((d) => {
        if (live && d && typeof d.today === 'object') setDay(d);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [version]);
  return day;
}
