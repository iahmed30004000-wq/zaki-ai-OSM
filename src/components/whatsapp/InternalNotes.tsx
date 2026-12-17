'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RiLockLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { screenApi as crmApi } from '@/lib/screen-api';
import { arDateShort } from '@/lib/format';

/**
 * «ملاحظات داخلية» ON A WHATSAPP CONVERSATION (the owner, 17/12) — what the staff tell each other about this customer.
 *
 * Inside the customer's card: beside the conversation on a desk, behind «⋮» on a phone. Said on the panel itself: they never reach
 * the customer (nothing sends them to Meta, the bot or a model). Each note keeps its author and its moment and is never edited or
 * deleted — a correction is a new note, as on an order. Writing needs `whatsapp.send` (the server asks the same); reading is the
 * inbox's own key.
 *
 * The latest 50 first, «أقدم» for the page before (a cursor on the oldest note shown). A colleague's new note appears when the
 * person comes back to the window, and every minute while the panel is open (`useLiveRefresh`) — merged by id, nothing jumps.
 */
interface Note {
  id: string;
  body: string;
  authorName: string | null;
  createdAt: string;
}
interface Page {
  notes?: Note[];
  hasOlder?: boolean;
}

const NOTES_REFRESH_MS = 60_000;
const path = (id: string) => `/api/whatsapp/conversations/${id}/notes`;

/** Two lists of notes as one, by id, oldest first (createdAt, then id — the server's own order). */
function merged(a: Note[], b: Note[]): Note[] {
  const byId = new Map(a.map((n) => [n.id, n]));
  for (const n of b) byId.set(n.id, n);
  return [...byId.values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt) || x.id.localeCompare(y.id));
}

export function InternalNotes({ conversationId, canWrite }: { conversationId: string; canWrite: boolean }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  // One conversation per mount: the inbox keys this panel by the conversation, so another one starts from nothing.
  useEffect(() => {
    let alive = true;
    (crmApi(path(conversationId)) as Promise<Page | null>)
      .then((d) => {
        if (!alive) return;
        setNotes(d?.notes ?? []);
        setHasOlder(Boolean(d?.hasOlder));
      })
      .catch((e) => {
        if (alive) setError((e instanceof Error && e.message) || 'تعذّر تحميل الملاحظات');
      });
    return () => {
      alive = false;
    };
  }, [conversationId]);

  // A colleague's note, when she comes back to the window (and every minute while the panel is open): the latest page, merged.
  const refresh = useCallback(async () => {
    try {
      const d = (await crmApi(path(conversationId))) as Page | null;
      setNotes((prev) => (prev ? merged(prev, d?.notes ?? []) : prev));
    } catch {
      /* the notes on screen stay; the next return asks again */
    }
  }, [conversationId]);
  useLiveRefresh(refresh, { initial: false, everyMs: NOTES_REFRESH_MS });

  const older = async () => {
    const first = notes?.[0];
    if (!first) return;
    try {
      const qs = `?beforeAt=${encodeURIComponent(first.createdAt)}&beforeId=${encodeURIComponent(first.id)}`;
      const d = (await crmApi(path(conversationId) + qs)) as Page | null;
      setNotes((prev) => merged(d?.notes ?? [], prev ?? []));
      setHasOlder(Boolean(d?.hasOlder));
    } catch (e) {
      setError((e instanceof Error && e.message) || 'تعذّر تحميل الملاحظات الأقدم');
      throw e;
    }
  };

  const save = async () => {
    const body = draft.trim();
    if (body.length < 2) return;
    setError(null);
    try {
      const d = (await crmApi(path(conversationId), {
        method: 'POST',
        body: JSON.stringify({ body }),
      })) as { note?: Note } | null;
      const note = d?.note;
      if (note) setNotes((prev) => merged(prev ?? [], [note]));
      setDraft('');
    } catch (e) {
      setError((e instanceof Error && e.message) || 'تعذّر حفظ الملاحظة');
      throw e;
    }
  };

  return (
    <section aria-label="ملاحظات داخلية">
      <p className="text-note font-bold text-[var(--sys-muted)] mb-1">ملاحظات داخلية</p>
      <p className="text-note text-[var(--sys-muted-foreground)] flex items-center gap-1 mb-2">
        <RiLockLine className="w-4 h-4 shrink-0" aria-hidden="true" /> بين الموظفين بس — ما بتوصل للزبون
      </p>
      {notes === null ? (
        error ? null : <p className="text-note text-[var(--sys-muted-foreground)]">جارٍ التحميل...</p>
      ) : notes.length === 0 ? (
        <p className="text-note text-[var(--sys-muted-foreground)]">ما في ملاحظات بعد.</p>
      ) : (
        <>
          {hasOlder && (
            <Button variant="quiet" size="sm" className="mb-1.5" onClick={older}>
              أقدم
            </Button>
          )}
          <ul className="space-y-1.5">
            {notes.map((n) => (
              <li key={n.id} className="p-2 rounded-lg bg-[var(--sys-surface)] text-note">
                <p className="text-[var(--sys-heading)] whitespace-pre-wrap break-words" dir="auto">{n.body}</p>
                <p className="mt-1 text-[var(--sys-muted-foreground)]">
                  {n.authorName || 'موظف'} · {arDateShort(n.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-note text-[var(--sys-destructive)]">{error}</p>}
      {canWrite && (
        <div className="mt-2 space-y-2">
          <Textarea
            aria-label="ملاحظة داخلية جديدة"
            placeholder="اكتبي ملاحظة للفريق..."
            rows={2}
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button variant="secondary" size="sm" disabled={draft.trim().length < 2} onClick={save}>
            احفظ الملاحظة
          </Button>
        </div>
      )}
    </section>
  );
}
