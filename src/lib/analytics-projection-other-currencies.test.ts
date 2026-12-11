import { describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

const { held } = vi.hoisted(() => ({ held: { keys: [] as string[] } }));
vi.mock('@/lib/authorization', () => ({ can: (_u: unknown, k: string) => held.keys.includes(k) }));

import { projectAnalytics } from './analytics-projection';
import { TEAM_PERMISSIONS } from '@/lib/ai-assistants';

const TEAM = [TEAM_PERMISSIONS[0]];

/** The leaderboard's «other currencies» commission is money about a person: it goes where `commissions` goes, and nowhere else. */
const MOD = { id: 'm1', name: 'سارة', confirmedOrders: 15, commissions: 45, commissionsOtherCurrencies: [{ currency: 'SYP', amount: 500 }] };
const ANALYTICS = { period: 'all', moderatorLeaderboard: [MOD], topModerator: MOD };
const USER = { id: 'u1' } as SessionUser;

describe('commissionsOtherCurrencies in the projection', () => {
  it('without the money key it leaves with `commissions`, from the leaderboard and from the top moderator', () => {
    held.keys = [...TEAM];
    const out = projectAnalytics(ANALYTICS, USER) as { moderatorLeaderboard?: Record<string, unknown>[]; topModerator?: Record<string, unknown> };
    const rows = [...(out.moderatorLeaderboard ?? []), ...(out.topModerator ? [out.topModerator] : [])];
    expect(rows.length).toBe(2);
    for (const row of rows) {
      expect(row).not.toHaveProperty('commissions');
      expect(row).not.toHaveProperty('commissionsOtherCurrencies');
    }
  });

  it('with the money key it stays', () => {
    held.keys = ['finance.view', ...TEAM];
    const out = projectAnalytics(ANALYTICS, USER) as { moderatorLeaderboard?: Record<string, unknown>[] };
    expect(out.moderatorLeaderboard?.[0]).toHaveProperty('commissionsOtherCurrencies');
  });
});
