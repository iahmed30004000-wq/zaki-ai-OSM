'use client';

import React, { createContext, useContext } from 'react';
import type { EngineDocument } from '@/lib/confirmation-center/rules-engine/model';

/**
 * THE DRAFT, HANDED TO WHOEVER PREVIEWS IT (RE5a2). `EngineEditorMount` owns the one editor state; the views are drawn by the page's loader and know nothing of it. This context carries the unsaved
 * document down — and only while it differs from what is saved (`null` otherwise) — so «جدول اليوم» can re-read through the draft-aware door. It carries a document and nothing else; reading it saves nothing.
 */
const Draft = createContext<EngineDocument | null>(null);
export function DraftPreviewProvider({ draft, children }: { draft: EngineDocument | null; children: React.ReactNode }) {
  return <Draft.Provider value={draft}>{children}</Draft.Provider>;
}
export const useDraftPreview = (): EngineDocument | null => useContext(Draft);
