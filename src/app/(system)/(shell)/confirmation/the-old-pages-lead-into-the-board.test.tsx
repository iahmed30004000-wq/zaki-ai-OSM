import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «الطلبات الجديدة» and «المتابعة» lead into «التوزيع» (Part 6)
 *
 *  1. `/confirmation/queue` → `/confirmation/distribution?view=stages`; `/confirmation/follow-up` → `?view=deferred`; `/confirmation/follow-up?tab=winback` → `?view=winback`.
 *  2. Only for who may open «التوزيع» (supervisor + team monitor or reassign). A supervisor without those keeps the two old screens exactly as they were — no redirect into a refusal.
 *  3. An agent is still sent to «طلباتي» as before (the follow-up page and the queue page keep that rule).
 * ═══════════════════════════════════════════════════════════════════════
 */

const { held, redirect } = vi.hoisted(() => ({
  held: new Set<string>(),
  redirect: vi.fn((to: string) => {
    throw new Error(`REDIRECT ${to}`);
  }),
}));

vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/lib/page-guard', () => ({ guardRoute: vi.fn(async () => undefined), requireShellContext: async () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/authorization', () => ({ can: (_u: unknown, k: string) => held.has(k) }));
vi.mock('@/lib/route-registry', () => ({
  findRoute: (p: string) => ({ path: p }),
  canAccessRoute: (_u: unknown, _r: unknown, can: (u: unknown, k: string) => boolean) => can({}, 'confirmation.supervise'),
}));
vi.mock('@/components/screens/ConfirmationQueueScreen', () => ({ ConfirmationQueueScreen: () => 'QUEUE-SCREEN' }));
vi.mock('@/components/screens/ConfirmationFollowUpScreen', () => ({ ConfirmationFollowUpScreen: () => 'FOLLOW-UP-SCREEN' }));

import QueuePage from './queue/page';
import FollowUpPage from './follow-up/page';

const where = async (run: () => Promise<unknown>) => {
  try {
    const out = await run();
    return { drawn: out };
  } catch (e) {
    return { to: String((e as Error).message).replace('REDIRECT ', '') };
  }
};

beforeEach(() => {
  held.clear();
  redirect.mockClear();
});

describe('a supervisor who may open the board', () => {
  beforeEach(() => ['confirmation.supervise', 'team.monitor'].forEach((k) => held.add(k)));

  it('«الطلبات الجديدة» → the stages view', async () => {
    expect(await where(() => QueuePage())).toEqual({ to: '/confirmation/distribution?view=stages' });
  });

  it('«المتابعة» → the deferred view', async () => {
    expect(await where(() => FollowUpPage({ searchParams: Promise.resolve({}) }))).toEqual({ to: '/confirmation/distribution?view=deferred' });
  });

  it('«المتابعة» with ?tab=winback → the winback view', async () => {
    expect(await where(() => FollowUpPage({ searchParams: Promise.resolve({ tab: 'winback' }) }))).toEqual({ to: '/confirmation/distribution?view=winback' });
  });
});

describe('a supervisor who may not open the board keeps the old screens', () => {
  beforeEach(() => held.add('confirmation.supervise'));

  it('the queue page draws the queue screen', async () => {
    expect((await where(() => QueuePage())).to).toBeUndefined();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('the follow-up page draws the follow-up screen', async () => {
    expect((await where(() => FollowUpPage({ searchParams: Promise.resolve({ tab: 'winback' }) }))).to).toBeUndefined();
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe('an agent', () => {
  it('is sent to her desk by both, as before', async () => {
    expect(await where(() => QueuePage())).toEqual({ to: '/confirmation/mine' });
    expect(await where(() => FollowUpPage({ searchParams: Promise.resolve({}) }))).toEqual({ to: '/confirmation/mine?tab=postponed' });
  });
});
