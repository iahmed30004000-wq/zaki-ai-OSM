import { describe, expect, it } from 'vitest';
import { filterCampaigns, NO_FILTER } from './campaign-filters';
import { campaignInsights } from './campaign-insights';

/**
 * F-34 · A-110 — A CAMPAIGN WHOSE SPEND FOR THE DAYS ON SCREEN IS NOT KNOWN («—»: `spend` and `net` null) IS NOT A WINNER, NOT A
 * LOSER, NOT «صرفت بلا طلبات», AND IS CROWNED NEITHER «أفضل عائد» NOR «أكبر خسارة».
 */

const unknown = {
  id: 'u', name: 'غير معروفة', code: 'UNK1', status: 'ACTIVE', platform: 'META', externalId: 'e1', hasProduct: true,
  adAccount: null, product: null, duplicateOf: null,
  money: { spend: null, net: null, roas: null },
  funnel: { brought: 0 },
};
const losing = { ...unknown, id: 'l', name: 'خاسرة', code: 'LOS1', money: { spend: 40, net: -40, roas: 0 } };

describe('a spend that is not known', () => {
  it('is in none of the money filters', () => {
    for (const quick of ['winning', 'losing', 'spentNoOrders'] as const) {
      expect(filterCampaigns([unknown], { ...NO_FILTER, quick }), quick).toEqual([]);
    }
    // … while a known one still is.
    expect(filterCampaigns([unknown, losing], { ...NO_FILTER, quick: 'losing' }).map((c) => c.id)).toEqual(['l']);
  });

  it('is crowned nothing and counted nowhere', () => {
    expect(campaignInsights([unknown], new Map())).toMatchObject({ best: null, worst: null, spentNoOrders: 0 });
    expect(campaignInsights([unknown, losing], new Map())).toMatchObject({ best: null, worst: { id: 'l', net: -40 }, spentNoOrders: 1 });
  });
});
