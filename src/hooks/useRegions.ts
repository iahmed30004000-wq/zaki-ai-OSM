'use client';

import { useContext, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { RegionsContext } from '@/hooks/regions-context';

export interface RegionOption {
  id: string;
  name: string;
  /**
   * How long this governorate has ACTUALLY taken, measured from delivered
   * orders — null where too few have been delivered to say anything
   * honest. See src/lib/delivery-time.ts.
   */
  delivery?: { medianDays: number; slowDays: number; samples: number } | null;
  /** The same thing in the words a person says, or null. */
  deliveryAr?: string | null;
}

/**
 * Governorates of the country currently selected in the shell. Every order
 * form reads them from here: a hard-coded list belongs to one country only,
 * and the delivery fee table is keyed by region id.
 *
 * INSIDE A WINDOW THAT ALREADY READ THEM (`RegionsProvider`, the order window — F-48 / A-020) the cards share that one read: a card
 * of the window used to ask `/api/geo/regions` for itself, four times for one opening. Outside a provider nothing changes: the hook
 * reads for itself, once per mount. `enabled: false` reads nothing (a provider whose window is shut).
 */
export function useRegions(options: { enabled?: boolean } = {}) {
  const shared = useContext(RegionsContext);
  const enabled = options.enabled !== false && shared === null;
  const [regions, setRegions] = useState<RegionOption[]>([]);
  const [countryName, setCountryName] = useState<string | null>(null);
  const [currency, setCurrency] = useState<{ code: string; minorUnit: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiJson<{
      country: { name: string; currencyCode?: string; minorUnit?: number };
      regions: RegionOption[];
    }>('/api/geo/regions')
      .then((data) => {
        if (cancelled) return;
        setRegions(data.regions);
        setCountryName(data.country.name);
        setCurrency(data.country.currencyCode ? { code: data.country.currencyCode, minorUnit: data.country.minorUnit ?? 2 } : null);
      })
      .catch(() => undefined)
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      // A window that closes (or whose country changes) leaves nothing behind: the next opening starts empty and `loading`, as a card that
      // mounted afresh always did — a governorate of the previous country is never offered under the new one, even if the read fails.
      setRegions([]);
      setCountryName(null);
      setCurrency(null);
      setLoading(true);
    };
  }, [enabled]);

  return shared ?? { regions, countryName, currency, loading };
}
