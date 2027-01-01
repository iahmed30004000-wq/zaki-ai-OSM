import { describe, expect, it, vi } from 'vitest';
import { nextCounterWatch, parseCounterWatch, stockWatchFacts } from './counter-watch';

/** The record behind «so many clean days in a row» that «جاهزية الربط» shows in «الإدارة العامة». */
const at = (iso: string) => new Date(iso);
const clean = (iso: string) => ({ at: at(iso), differences: 0, problems: 0 });

describe('the clean days of a watched country', () => {
  it('start at the first clean comparison and keep their start while every one after it is clean', () => {
    const a = nextCounterWatch(null, clean('2027-01-01T10:00:00Z'));
    expect(a).toEqual({ checkedAt: '2027-01-01T10:00:00.000Z', cleanSince: '2027-01-01T10:00:00.000Z', differences: 0, problems: 0 });
    const b = nextCounterWatch(a, clean('2027-01-01T11:00:00Z'));
    expect(b).toMatchObject({ checkedAt: '2027-01-01T11:00:00.000Z', cleanSince: '2027-01-01T10:00:00.000Z' });
  });

  it('end at a difference, and at a problem in the shelves themselves; the next clean one starts again', () => {
    const a = nextCounterWatch(null, clean('2027-01-01T10:00:00Z'));
    for (const bad of [{ differences: 2, problems: 0 }, { differences: 0, problems: 1 }]) {
      const b = nextCounterWatch(a, { at: at('2027-01-01T11:00:00Z'), ...bad });
      expect(b).toMatchObject({ cleanSince: null, ...bad });
      expect(nextCounterWatch(b, clean('2027-01-01T12:00:00Z')).cleanSince).toBe('2027-01-01T12:00:00.000Z');
    }
  });

  it('a day without a comparison proves nothing: the count starts again', () => {
    const a = nextCounterWatch(null, clean('2027-01-01T10:00:00Z'));
    expect(nextCounterWatch(a, clean('2027-01-02T10:00:00Z')).cleanSince).toBe('2027-01-01T10:00:00.000Z');
    expect(nextCounterWatch(a, clean('2027-01-02T10:00:01Z')).cleanSince).toBe('2027-01-02T10:00:01.000Z');
  });

  it('an unreadable record counts nothing', () => {
    for (const raw of [null, '', 'x', '{}', '{"checkedAt":"no","differences":0,"problems":0}', '{"checkedAt":"2027-01-01T10:00:00Z","differences":-1,"problems":0}']) expect(parseCounterWatch(raw)).toBeNull();
  });
});

describe('what the registry says of it', () => {
  const record = JSON.stringify(nextCounterWatch(null, clean('2027-01-01T10:00:00Z')));
  const client = (rows: { key: string; value: string }[]) => ({ systemSetting: { findMany: vi.fn(async () => rows) } }) as never;

  it('a watched country with its figures, one not compared yet with nulls, one that is OFF with nulls even when an older record is there', async () => {
    const facts = await stockWatchFacts(
      client([
        { key: 'erp.counter.mode:a', value: '{"mode":"SHADOW"}' },
        { key: 'erp.counter.watch:a', value: record },
        { key: 'erp.counter.mode:b', value: '{"mode":"SHADOW"}' },
        { key: 'erp.counter.watch:c', value: record },
      ]),
      ['a', 'b', 'c'],
    );
    const none = { checked_at: null, clean_since: null, differences: null, problems: null };
    expect(facts).toEqual([
      { country_id: 'a', mode: 'SHADOW', checked_at: '2027-01-01T10:00:00.000Z', clean_since: '2027-01-01T10:00:00.000Z', differences: 0, problems: 0 },
      { country_id: 'b', mode: 'SHADOW', ...none },
      { country_id: 'c', mode: 'OFF', ...none },
    ]);
  });

  it('no country, no question', async () => {
    expect(await stockWatchFacts(client([]), [])).toEqual([]);
  });
});
