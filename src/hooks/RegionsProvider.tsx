'use client';

import React, { useMemo } from 'react';
import { RegionsContext } from '@/hooks/regions-context';
import { useRegions } from '@/hooks/useRegions';

/**
 * ONE READ OF THE GOVERNORATES FOR A WHOLE WINDOW (F-48 / A-020).
 *
 * The order window opened with `/api/geo/regions` four times: the customer card, the dialogs of the decisions and the governorate field
 * each read for themselves. The window reads once here, when it opens (and again at the next opening — a country may have changed
 * since), and every card under it reads the same answer through `useRegions`.
 */
export function RegionsProvider({ enabled = true, children }: { enabled?: boolean; children: React.ReactNode }) {
  const { regions, countryName, currency, loading } = useRegions({ enabled });
  const value = useMemo(() => ({ regions, countryName, currency, loading }), [regions, countryName, currency, loading]);
  return <RegionsContext.Provider value={value}>{children}</RegionsContext.Provider>;
}
