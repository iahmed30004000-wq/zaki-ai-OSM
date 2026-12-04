'use client';

import React, { createContext, useContext, useMemo, useState } from 'react';

/**
 * WHICH RULE THE LIBRARY HAS SELECTED (RE3d) — the one small interface between the library and the rule builder (RE3c2). The library calls `select(id)` when a card is chosen; the builder
 * reads `selectedRuleId` and opens that rule for editing (or `null`: nothing chosen, a new rule). Outside a provider it is inert (`null`, and `select` does nothing), so neither side needs the other to render.
 */
export interface LibrarySelection {
  selectedRuleId: string | null;
  select: (ruleId: string | null) => void;
}

const INERT: LibrarySelection = { selectedRuleId: null, select: () => undefined };
const Context = createContext<LibrarySelection>(INERT);

export const useLibrarySelection = (): LibrarySelection => useContext(Context);

export function LibrarySelectionProvider({ children }: { children: React.ReactNode }) {
  const [selectedRuleId, select] = useState<string | null>(null);
  const value = useMemo(() => ({ selectedRuleId, select }), [selectedRuleId]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
