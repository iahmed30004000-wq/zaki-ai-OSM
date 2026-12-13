// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN_KEY, campaignCode, rememberCampaign } from './campaign-code';

describe('the campaign code of a visit', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('is put away when first seen and read back on an address with no code', () => {
    window.history.replaceState({}, '', '/s/demo?c=SPRING1');
    expect(rememberCampaign()).toBe('SPRING1');
    window.history.replaceState({}, '', '/s/demo/p/SERUM-1');
    expect(campaignCode()).toBe('SPRING1');
  });

  it('a second ad click with another code replaces the first (the newer wins, as the landing form always did)', () => {
    window.history.replaceState({}, '', '/s/demo?c=SPRING1');
    rememberCampaign();
    window.history.replaceState({}, '', '/s/demo?c=SUMMER2');
    rememberCampaign();
    window.history.replaceState({}, '', '/s/demo/cart');
    expect(campaignCode()).toBe('SUMMER2');
    expect(sessionStorage.getItem(CAMPAIGN_KEY)).toBe('SUMMER2');
  });

  it('a visit with no code carries none and stores nothing', () => {
    window.history.replaceState({}, '', '/s/demo');
    expect(campaignCode()).toBe('');
    expect(sessionStorage.getItem(CAMPAIGN_KEY)).toBeNull();
  });

  it('private browsing (storage refuses): the address’s code still travels, else none — and nothing throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    window.history.replaceState({}, '', '/s/demo?c=SPRING1');
    expect(campaignCode()).toBe('SPRING1');
    window.history.replaceState({}, '', '/s/demo/cart');
    expect(campaignCode()).toBe('');
  });
});
