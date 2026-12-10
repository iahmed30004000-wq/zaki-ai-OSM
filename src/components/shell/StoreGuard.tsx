'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiJson, setPageStore } from '@/lib/api-client';
import { STORE_CHANGED_AR, STORE_CHANGED_EVENT } from '@/lib/store-header';

/**
 * A PAGE ACTS FOR THE STORE IT WAS DRAWN FOR (audit F-08 · A-123).
 *
 * The chosen store is one cookie for the whole browser. A second tab that picks another store moves every request of this one,
 * while this page still shows the first store's name, currency and numbers. Two halves keep the page honest:
 *  - it tells `apiFetch` which store it was drawn for, so every WRITE carries it and the server refuses (409) when the cookie holds another one;
 *  - when the tab comes back to the front it asks `/api/context` which store is chosen now, and says so BEFORE the person presses anything.
 * Either way the answer is one sentence and one button: the page is read again, for the store that is chosen now. Nothing is hidden or reloaded behind her back —
 * what she typed stays on the screen until she presses.
 */
export function StoreGuard({ storeId }: { storeId?: string }) {
  const [moved, setMoved] = useState(false);
  const drawnFor = useRef(storeId);
  const movedRef = useRef(false);
  useEffect(() => {
    movedRef.current = moved;
  }, [moved]);

  useEffect(() => {
    drawnFor.current = storeId;
    setPageStore(storeId ?? null);
    return () => setPageStore(null);
  }, [storeId]);

  useEffect(() => {
    const say = () => setMoved(true);
    window.addEventListener(STORE_CHANGED_EVENT, say);
    return () => window.removeEventListener(STORE_CHANGED_EVENT, say);
  }, []);

  useEffect(() => {
    let alive = true;
    let asking = false; // one look at a time, and none once the notice is up
    const look = () => {
      if (asking || movedRef.current || document.visibilityState !== 'visible' || !drawnFor.current) return;
      asking = true;
      apiJson<{ selection?: { storeId?: string | null } | null }>('/api/context')
        .then((a) => {
          const now = a.selection?.storeId;
          if (alive && now && drawnFor.current && now !== drawnFor.current) setMoved(true);
        })
        .catch(() => undefined) // a read that failed says nothing: the writes still carry the store and are refused by the server
        .finally(() => {
          asking = false;
        });
    };
    document.addEventListener('visibilitychange', look);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', look);
    };
  }, []);

  if (!moved) return null;
  return (
    <div role="alert" data-testid="store-changed" className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-3 border-b border-[var(--sys-warning)] bg-[var(--sys-warning-soft)] px-4 py-2 text-sm text-[var(--sys-warning)]">
      <span>{STORE_CHANGED_AR}</span>
      <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
        حمّل الصفحة
      </Button>
    </div>
  );
}
