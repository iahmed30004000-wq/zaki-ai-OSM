'use client';

import React, { createContext, useContext } from 'react';

/**
 * WHAT THE EDITOR READ, FOR THE CARDS BESIDE IT THAT WRITE THE SAME DOCUMENT (D-11, option ب). The experiment card («ابدأ تجربة» · «الغي») writes a new version of the engine's document;
 * it sends the `savedAt` the editor read (so the door refuses it when somebody else saved since) and hands the new `savedAt` back through `adopt` — her own experiment is then never
 * «somebody saved since» for her next «احفظ». Outside the editor (no provider) the card sends nothing and adopts nothing: as before.
 */
export interface EngineRead {
  /** The editor's read: an instant, `null` = nothing was stored, `undefined` = not read yet (nothing is sent). */
  savedAt: string | null | undefined;
  adopt: (savedAt: string) => void;
}

const Context = createContext<EngineRead | null>(null);

export function EngineReadProvider({ value, children }: { value: EngineRead; children: React.ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useEngineRead = (): EngineRead | null => useContext(Context);
