import { describe, expect, it } from 'vitest';
import { validateBacklogRelease } from './model';
import { CENTER_RANGES } from '../settings-model';
import { WINBACK_BOUNDS } from '../../winback';

describe('the backlog release’s order and the same-day wait (owner options, 11/12/2026)', () => {
  it('«order» is optional (a stored release without it is valid and reads as today’s oldest-first), and only OLDEST / NEWEST', () => {
    expect(validateBacklogRelease({ enabled: true, time: '09:00', max: 500 }).ok).toBe(true);
    const newest = validateBacklogRelease({ enabled: true, time: '09:00', max: 500, order: 'NEWEST' });
    expect(newest.ok && newest.value.order).toBe('NEWEST');
    expect(validateBacklogRelease({ enabled: true, time: '09:00', max: 500, order: 'RANDOM' }).ok).toBe(false);
  });

  it('the store’s «after N days» range now starts at 0 (same day) and keeps its maximum; the company rule’s own minimum is untouched', () => {
    expect(CENTER_RANGES.winbackAfterDays).toEqual({ min: 0, max: WINBACK_BOUNDS.coolingDays.max });
    expect(WINBACK_BOUNDS.coolingDays.min).toBe(1);
  });
});
