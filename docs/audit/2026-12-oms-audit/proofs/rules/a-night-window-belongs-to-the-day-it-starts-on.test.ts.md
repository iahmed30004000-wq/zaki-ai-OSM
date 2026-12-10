# a-night-window-belongs-to-the-day-it-starts-on.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-041** — a night window on a named day («الخميس 22:00 → 02:00») runs on the wrong small hours

```ts
import { describe, expect, it } from 'vitest';
import { momentOf, scheduleFits } from '@/lib/confirmation-center/rules-engine/resolve';
import type { Schedule } from '@/lib/confirmation-center/rules-engine/model';

/**
 * AUDIT PROOF (rules-08) — a rule «الخميس من 22:00 لـ02:00».
 *
 * The builder lets her choose «أيام معيّنة» and a window whose end is before its start (`RuleBuilderCard.tsx`: two `type="time"` inputs, nothing compares them), `readWindow` accepts it and
 * `inWindow` reads it as a window through midnight (`resolve.ts`: `f <= t ? … : minute >= f || minute < t`). The day, though, is asked of the CURRENT calendar day
 * (`scheduleFits`: `dayFits(s.weekdays, m.weekday) && timeFits(m.minute, s.window)`), so the two hours after midnight are taken from the morning of the named day, not from the night
 * that started on it: the Thursday-night rule is on Thursday 00:00–02:00 (Wednesday's night) and off on Friday 00:00–02:00 (its own night). A range of dates has the same cut on its last night.
 *
 * Store time Asia/Amman (UTC+3 all year). 2026-12-10 is a Thursday.
 */
const TZ = 'Asia/Amman';
const at = (local: string) => momentOf(new Date(`${local}:00+03:00`), TZ);
const THURSDAY = 4;
const thursdayNight: Schedule = { kind: 'RECURRING', weekdays: [THURSDAY], window: { from: '22:00', to: '02:00' } };

describe('rules-08 — a window through midnight on a named day', () => {
  it('the premise: 2026-12-10 is a Thursday in the store, and the rule is on at 23:00 that night', () => {
    expect(at('2026-12-10T23:00').weekday).toBe(THURSDAY);
    expect(scheduleFits(thursdayNight, at('2026-12-10T23:00'), undefined)).toBe(true);
  });

  it('«الخميس من 22:00 لـ02:00» is still on at 01:00 after that midnight (Friday on the calendar)', () => {
    expect(scheduleFits(thursdayNight, at('2026-12-11T01:00'), undefined)).toBe(true);
  });

  it('…and is not on at 01:00 on Thursday morning, which is Wednesday\'s night', () => {
    expect(scheduleFits(thursdayNight, at('2026-12-10T01:00'), undefined)).toBe(false);
  });

  it('a range «من 10/12 لـ10/12 من 22:00 لـ02:00» covers the night of the 10th, not the small hours before it', () => {
    const oneNight: Schedule = { kind: 'RANGE', from: '2026-12-10', to: '2026-12-10', window: { from: '22:00', to: '02:00' } };
    expect({ before: scheduleFits(oneNight, at('2026-12-10T01:00'), undefined), after: scheduleFits(oneNight, at('2026-12-11T01:00'), undefined) }).toEqual({ before: false, after: true });
  });
});
```
