import { momentOf } from '@/lib/confirmation-center/rules-engine/resolve';

/** THE STORE'S DAY (G23): the `YYYY-MM-DD` of `nowMs` in the store's timezone — the one function behind «بكرا», «الأسبوع الجاي» and the library's drops, so the simple editor says the same «today» as the pro canvas (`world.startDate`, from `momentOf`). Without a timezone (the door has not answered yet) the browser's own day. */
export function storeToday(nowMs: number, timezone?: string | null): string {
  return timezone ? momentOf(new Date(nowMs), timezone).date : localToday(new Date(nowMs));
}

/** The browser's own date as `YYYY-MM-DD` — the screens' default for «today» (a component may read the clock; the model may not). The instant is a parameter for tests. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
