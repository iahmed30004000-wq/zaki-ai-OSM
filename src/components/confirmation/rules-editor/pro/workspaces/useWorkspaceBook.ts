'use client';

import { useCallback, useMemo, useState } from 'react';
import { loadBook, storageForUser } from './builtin';
import { writeWorkspaces, type WorkspaceBook, type WorkspaceStorage } from './model';

/**
 * The one hook the parent needs for the menu: the book read once (never throws), and every change written through the model's storage under the person's own key.
 * `persisted` is false when the browser refused the last write. The storage is injected (the screen passes `window.localStorage` where it exists).
 */
export function useWorkspaceBook(storage: WorkspaceStorage, userId: string): { book: WorkspaceBook; setBook: (b: WorkspaceBook) => void; persisted: boolean } {
  const scoped = useMemo(() => storageForUser(storage, userId), [storage, userId]);
  const [book, setBookState] = useState<WorkspaceBook>(() => loadBook(scoped).book);
  const [persisted, setPersisted] = useState(true);
  const setBook = useCallback(
    (next: WorkspaceBook) => {
      setBookState(next);
      setPersisted(writeWorkspaces(scoped, next));
    },
    [scoped],
  );
  return { book, setBook, persisted };
}
