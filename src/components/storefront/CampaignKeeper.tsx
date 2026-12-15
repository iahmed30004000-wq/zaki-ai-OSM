'use client';

import { useEffect } from 'react';
import { rememberCampaign } from '@/lib/campaign-code';

/**
 * Puts the advert's campaign code away the moment a public page of the shop is first seen (see `campaign-code.ts`),
 * so an order sent from a page without `?c=` still carries it. Draws nothing.
 */
export function CampaignKeeper() {
  useEffect(() => {
    rememberCampaign();
  }, []);
  return null;
}
