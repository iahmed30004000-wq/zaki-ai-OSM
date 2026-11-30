import { describe, expect, it } from 'vitest';
import type { SessionUser } from '@/types/auth';
import { mayOpenColleaguesOrder } from './mayOpenColleaguesOrder';

const user = (id: string, permissions: string[], role = 'AGENT') =>
  ({ id, role, status: 'ACTIVE', permissions }) as unknown as SessionUser;

describe('mayOpenColleaguesOrder — by role key, never by name', () => {
  const order = { claimedById: 'u-holder' };
  it('the agent who holds it', () => expect(mayOpenColleaguesOrder({ user: user('u-holder', ['confirmation.work']), order })).toBe(true));
  it('another agent: no', () => expect(mayOpenColleaguesOrder({ user: user('u-other', ['confirmation.work']), order })).toBe(false));
  it('confirmation.reassign', () => expect(mayOpenColleaguesOrder({ user: user('u-x', ['confirmation.reassign']), order })).toBe(true));
  it('team.monitor', () => expect(mayOpenColleaguesOrder({ user: user('u-x', ['team.monitor']), order })).toBe(true));
  it('full access', () => expect(mayOpenColleaguesOrder({ user: user('u-x', [], 'SUPER_ADMIN'), order })).toBe(true));
  it('nobody signed in: no', () => expect(mayOpenColleaguesOrder({ user: null, order })).toBe(false));
  it('unheld order is nobody\'s: an agent without the keys gets no', () =>
    expect(mayOpenColleaguesOrder({ user: user('u-other', []), order: { claimedById: null } })).toBe(false));
});
