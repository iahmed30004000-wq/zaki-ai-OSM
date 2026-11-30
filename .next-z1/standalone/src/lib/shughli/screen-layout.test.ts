import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * WHO GETS «شغلي». An overseer who pulls gets it by permission; an agent who pulls gets it only while the agents' flow is ON in the store she stands in; and
 * nothing that goes wrong ever takes the old screen away.
 */

const { full, flow, ctx } = vi.hoisted(() => ({
  full: { value: false },
  flow: { fn: vi.fn() },
  ctx: { fn: vi.fn() },
}));

vi.mock('../authorization', () => ({
  can: (user: { permissions: string[] }, permission: string) => user.permissions.includes(permission),
  hasFullAccess: () => full.value,
}));
vi.mock('../confirmation-center/agent-flow', () => ({ agentFlowOn: (...a: unknown[]) => flow.fn(...a) }));
vi.mock('../geo-context', () => ({ requireContext: (...a: unknown[]) => ctx.fn(...a) }));

import { deskLayoutFor } from './screen-layout';

const who = (...permissions: string[]) => ({ id: 'u1', permissions }) as unknown as SessionUser;
const AGENT = ['confirmation.work', 'confirmation.pull', 'orders.contact_log'];

beforeEach(() => {
  full.value = false;
  flow.fn = vi.fn().mockResolvedValue(false);
  ctx.fn = vi.fn().mockResolvedValue({ companyId: 'c1', storeId: 's1' });
});

describe('an agent follows the store\'s switch', () => {
  it('switch OFF + agent who pulls → «طلباتي»', async () => {
    expect(await deskLayoutFor(who(...AGENT))).toBe('classic');
    expect(flow.fn).toHaveBeenCalledWith('c1', 's1');
  });

  it('switch ON + agent who pulls → «شغلي», asked for the store she stands in', async () => {
    flow.fn.mockResolvedValue(true);
    expect(await deskLayoutFor(who(...AGENT))).toBe('shughli');
    expect(flow.fn).toHaveBeenCalledWith('c1', 's1');
  });

  it('switch ON + agent WITHOUT the pull key → «طلباتي», and the switch is not even asked', async () => {
    flow.fn.mockResolvedValue(true);
    expect(await deskLayoutFor(who('confirmation.work'))).toBe('classic');
    expect(flow.fn).not.toHaveBeenCalled();
  });

  it('switch ON + an agent whose role holds `confirmation.supervise` but not an overseer key → follows the switch, not that key', async () => {
    expect(await deskLayoutFor(who(...AGENT, 'confirmation.supervise'))).toBe('classic');
    flow.fn.mockResolvedValue(true);
    expect(await deskLayoutFor(who(...AGENT, 'confirmation.supervise'))).toBe('shughli');
  });

  it('the switch throws → «طلباتي»', async () => {
    flow.fn.mockRejectedValue(new Error('boom'));
    expect(await deskLayoutFor(who(...AGENT))).toBe('classic');
  });

  it('no store picked / the store is not hers (the context throws) → «طلباتي», the switch not asked', async () => {
    ctx.fn.mockRejectedValue(new Error('STORE_REQUIRED'));
    flow.fn.mockResolvedValue(true);
    expect(await deskLayoutFor(who(...AGENT))).toBe('classic');
    expect(flow.fn).not.toHaveBeenCalled();
  });
});

describe('whoever oversees the desk keeps it by permission, the switch not asked', () => {
  it.each(['confirmation.reassign', 'team.monitor'])('who pulls and holds %s gets «شغلي» with the switch OFF', async (key) => {
    expect(await deskLayoutFor(who(...AGENT, key))).toBe('shughli');
    expect(flow.fn).not.toHaveBeenCalled();
    expect(ctx.fn).not.toHaveBeenCalled();
  });

  it('the owner (full access) too — even when no store is picked', async () => {
    full.value = true;
    ctx.fn.mockRejectedValue(new Error('STORE_REQUIRED'));
    expect(await deskLayoutFor(who('confirmation.pull'))).toBe('shughli');
  });

  it('who does not pull keeps the screen she reads colleagues on, switch ON or not', async () => {
    flow.fn.mockResolvedValue(true);
    expect(await deskLayoutFor(who('confirmation.work', 'team.monitor'))).toBe('classic');
  });
});

describe('it fails to the old screen', () => {
  it('a session that cannot be read', async () => {
    expect(await deskLayoutFor(null as unknown as SessionUser)).toBe('classic');
  });
});
