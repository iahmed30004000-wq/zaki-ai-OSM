import { describe, expect, it } from 'vitest';
import { CENTER_SETTINGS_TODAY } from '@/lib/confirmation-center/settings-model';
import { modeSince } from './since';

const R = CENTER_SETTINGS_TODAY;
const M = { ...R, mode: 'MANUAL' as const };
const doc = (current: typeof R, effectiveAt: string, previous: { rule: typeof R; replacedAt: string }[]) => ({
  v: 1 as const, current, effectiveAt, savedAt: effectiveAt, byUserId: null, previous: previous.map((p) => ({ ...p, byUserId: null })),
});
const NOW = Date.parse('2026-03-01T00:00:00Z');

describe('modeSince', () => {
  it('nothing saved: unknown', () => expect(modeSince(null, NOW)).toBeNull());
  it('the moment the current mode began', () => {
    expect(modeSince(doc(M, '2026-02-01T00:00:00Z', [{ rule: R, replacedAt: '2026-02-01T00:00:00Z' }, { rule: R, replacedAt: '2026-01-01T00:00:00Z' }]), NOW)).toBe('2026-02-01T00:00:00Z');
  });
  it('a later save that kept the same mode does not move «since»', () => {
    const d = doc({ ...M, pullOrder: ['NEW'] }, '2026-02-20T00:00:00Z', [
      { rule: M, replacedAt: '2026-02-20T00:00:00Z' },
      { rule: R, replacedAt: '2026-02-01T00:00:00Z' },
      { rule: R, replacedAt: '2026-01-01T00:00:00Z' },
    ]);
    expect(modeSince(d, NOW)).toBe('2026-02-01T00:00:00Z');
  });
  it('a run that reaches the oldest kept version has no known start', () => {
    expect(modeSince(doc(R, '2026-02-01T00:00:00Z', [{ rule: R, replacedAt: '2026-02-01T00:00:00Z' }]), NOW)).toBeNull();
  });
  it('a pending change is not the mode in force', () => {
    const d = doc(M, '2026-04-01T00:00:00Z', [{ rule: R, replacedAt: '2026-04-01T00:00:00Z' }, { rule: M, replacedAt: '2026-02-01T00:00:00Z' }]);
    expect(modeSince(d, NOW)).toBe('2026-02-01T00:00:00Z');
  });
});
