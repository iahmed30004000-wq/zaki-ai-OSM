import { describe, it, expect, vi, beforeEach } from 'vitest';

const held = new Set<string>();
const redirect = vi.fn((to: string) => { throw new Error(`REDIRECT:${to}`); });
vi.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) }));
vi.mock('@/lib/page-guard', () => ({ requireShellContext: async () => ({ user: {} }), guardRoute: vi.fn(async () => undefined) }));
vi.mock('@/lib/authorization', () => ({ can: (_u: unknown, k: string) => held.has(k) }));
vi.mock('@/components/screens/ConfirmationDistributionScreen', () => ({ ConfirmationDistributionScreen: () => null }));

import Page from './page';

beforeEach(() => { held.clear(); redirect.mockClear(); });

describe('/confirmation/distribution entry', () => {
  it('a confirmation agent has no entry — she goes to «طلباتي»', async () => {
    held.add('confirmation.work'); held.add('confirmation.pull');
    await expect(Page()).rejects.toThrow('REDIRECT:/confirmation/mine');
  });
  it('supervise alone is not enough', async () => {
    held.add('confirmation.supervise');
    await expect(Page()).rejects.toThrow('REDIRECT:/confirmation/mine');
  });
  it('a supervisor who may monitor the team enters', async () => {
    held.add('confirmation.supervise'); held.add('team.monitor');
    await expect(Page()).resolves.toBeTruthy();
  });
  it('a supervisor who may reassign enters', async () => {
    held.add('confirmation.supervise'); held.add('confirmation.reassign');
    await expect(Page()).resolves.toBeTruthy();
  });
});
