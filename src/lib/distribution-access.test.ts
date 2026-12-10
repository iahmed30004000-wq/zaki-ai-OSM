import { describe, expect, it } from 'vitest';
import { DISTRIBUTION_VIEWS, distributionHref, isDistributionView, mayOpenDistribution } from './distribution-access';

const holds = (...keys: string[]) => (k: string) => keys.includes(k);

describe('who may open «التوزيع»', () => {
  it('needs the supervisor key AND either the team key or the reassign key', () => {
    expect(mayOpenDistribution(holds('confirmation.supervise', 'team.monitor'))).toBe(true);
    expect(mayOpenDistribution(holds('confirmation.supervise', 'confirmation.reassign'))).toBe(true);
    expect(mayOpenDistribution(holds('confirmation.supervise'))).toBe(false);
    expect(mayOpenDistribution(holds('team.monitor', 'confirmation.reassign'))).toBe(false);
    expect(mayOpenDistribution(holds())).toBe(false);
  });
});

describe('the views', () => {
  it('are the three the board draws, and the link names one of them', () => {
    expect([...DISTRIBUTION_VIEWS]).toEqual(['stages', 'deferred', 'winback']);
    expect(distributionHref('stages')).toBe('/confirmation/distribution?view=stages');
    expect(distributionHref('deferred')).toBe('/confirmation/distribution?view=deferred');
    expect(isDistributionView('winback')).toBe(true);
    expect(isDistributionView('queue')).toBe(false);
    expect(isDistributionView(null)).toBe(false);
  });
});
