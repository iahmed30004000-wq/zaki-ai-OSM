import { createContext } from 'react';
import type { RegionOption } from '@/hooks/useRegions';

/** What a window that already read the governorates hands to the cards inside it (F-48 / A-020). */
export interface RegionsValue {
  regions: RegionOption[];
  countryName: string | null;
  currency: { code: string; minorUnit: number } | null;
  loading: boolean;
}

export const RegionsContext = createContext<RegionsValue | null>(null);
