'use client';

/**
 * THE DRAFTS OF THE ORDER WINDOW (audit F-01 · A-001 · A-003 · A-004).
 *
 * A window never decides over an open edit. Every card of the order window that can hold input which differs from the saved
 * order registers here while it does, under its Arabic title, and un-registers when the input is saved, cancelled or gone.
 * The buttons that write a DECISION (confirm, reject, postpone, follow up, no answer, wrong number, the twin verdicts,
 * «العميل أجاب») read this list: while it is not empty they are shut and a sentence names the cards.
 *
 * Outside a provider (a card drawn alone, the desk's inline buttons) nothing is registered and nothing is shut — the doors
 * do not change, so a client that does not register behaves as it always did.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

interface DraftEntry {
  label: string;
  /** The lines form's count of pieces differs from the saved one: the pieces card cannot be saved over it. */
  countChanged: boolean;
}

interface Registry {
  entries: Record<string, DraftEntry>;
  set: (key: string, entry: DraftEntry | null) => void;
}

const RegistryContext = createContext<Registry | null>(null);

export function OrderDraftsProvider({ children }: { children: React.ReactNode }) {
  const [entries, setEntries] = useState<Record<string, DraftEntry>>({});
  const set = useCallback((key: string, entry: DraftEntry | null) => {
    setEntries((prev) => {
      const had = prev[key];
      if (!entry) {
        if (!had) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      if (had && had.label === entry.label && had.countChanged === entry.countChanged) return prev;
      return { ...prev, [key]: entry };
    });
  }, []);
  const value = useMemo(() => ({ entries, set }), [entries, set]);
  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

/**
 * A card says whether it holds input that differs from the saved order. `dirty` is a comparison with the saved order, never
 * «the form is open»: an open, untouched form shuts nothing.
 */
export function useOrderDraft(key: string, opts: { dirty: boolean; label: string; countChanged?: boolean }): void {
  const registry = useContext(RegistryContext);
  const set = registry?.set;
  const { dirty, label } = opts;
  const countChanged = !!opts.countChanged;
  useEffect(() => {
    if (!set) return;
    set(key, dirty ? { label, countChanged } : null);
  }, [set, key, dirty, label, countChanged]);
  useEffect(() => {
    if (!set) return;
    return () => set(key, null);
  }, [set, key]);
}

export interface OpenDrafts {
  /** The Arabic titles of the cards that hold a draft, in the order they registered. */
  labels: string[];
  any: boolean;
  /** The lines form's count differs from the saved one. */
  countChanged: boolean;
}

const NONE: OpenDrafts = { labels: [], any: false, countChanged: false };

export function useOpenDrafts(): OpenDrafts {
  const registry = useContext(RegistryContext);
  const entries = registry?.entries;
  return useMemo(() => {
    if (!entries) return NONE;
    const list = Object.values(entries);
    if (list.length === 0) return NONE;
    return { labels: list.map((e) => e.label), any: true, countChanged: list.some((e) => e.countChanged) };
  }, [entries]);
}

/** The sentence drawn above the buttons (a phone has no tooltip). */
export function openDraftsSentence(labels: string[]): string {
  const names = labels.map((l) => `«${l}»`).join('، ');
  return `في تعديل غير محفوظ في ${names} — احفظه أو ألغِه قبل أي قرار على الطلب.`;
}

/** Asked before a window or an arrow throws the drafts away. */
export const DISCARD_DRAFT_QUESTION = 'عندك تعديل غير محفوظ — تجاهله؟';
