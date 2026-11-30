'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import type { CenterConflict } from '@/lib/confirmation-center/conflicts';
import type { TodayTable } from '@/lib/confirmation-center/rules-view';
import type { CenterAnswer, CenterView, CheckAnswer, Draft } from './types';
import type { When } from './SaveBar';

/**
 * THE RULES CENTRE'S STATE: what the server holds, the draft being typed, and the server's answer about that draft. The
 * browser judges nothing: every change of the draft is sent to the server's check (the same validator a save runs), a moment
 * after the typing stops, and «احفظ» waits for that answer.
 */
export const CENTER_DOOR = '/api/settings/confirmation-center';
export const CHECK_AFTER_MS = 500;
export const SOMEONE_SAVED_FIRST = 'حدا حفظ قبلك بعد ما فتحت الصفحة — آخر حفظ بيغلب، وهلق انحفظ اللي إنت كاتبه. راجع النسخ.';

const post = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const draftFrom = (view: CenterView): Draft => ({ settings: structuredClone(view.pending?.settings ?? view.settings), seats: structuredClone(view.seats) });

/** The refusal's conflicts, when the server sent them with it. */
const conflictsOf = (e: unknown): CenterConflict[] | null => {
  const list = (e as { data?: { conflicts?: unknown } }).data?.conflicts;
  return Array.isArray(list) ? (list as CenterConflict[]) : null;
};

export function useCenter() {
  const [view, setView] = useState<CenterView | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [checked, setChecked] = useState<{ for: string; conflicts: CenterConflict[]; table: TodayTable } | null>(null);
  const [checkFailed, setCheckFailed] = useState<string | null>(null);
  const [when, setWhen] = useState<When>('NEXT_WORK_START');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const asked = useRef('');

  const take = useCallback((next: CenterView) => {
    setView(next);
    setDraft(draftFrom(next));
    setChecked(null);
    setCheckFailed(null);
  }, []);

  const load = useCallback(async () => {
    setFailed(null);
    try {
      const answer = await apiJson<CenterAnswer>(CENTER_DOOR);
      setCanEdit(!!answer.canEdit);
      take(answer.confirmationCenter);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'تعذّر التحميل');
    }
  }, [take]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = !!view && !!draft && JSON.stringify(draft) !== JSON.stringify(draftFrom(view));
  const key = draft ? JSON.stringify([draft, when]) : '';

  useEffect(() => {
    if (!canEdit || !dirty || !draft) return;
    asked.current = key;
    setCheckFailed(null);
    const timer = setTimeout(() => {
      const seatsMoved = JSON.stringify(draft.seats) !== JSON.stringify(view?.seats);
      apiJson<CheckAnswer>(CENTER_DOOR, post({ action: 'check', settings: draft.settings, when, ...(seatsMoved ? { seats: draft.seats } : {}) }))
        .then((a) => {
          if (asked.current === key) setChecked({ for: key, conflicts: a.conflicts, table: a.todayTable });
        })
        .catch((e) => {
          if (asked.current === key) setCheckFailed(e instanceof Error ? e.message : 'تعذّر الفحص');
        });
    }, CHECK_AFTER_MS);
    return () => clearTimeout(timer);
    // `key` is the draft said as text: the effect runs again exactly when the draft's content moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, canEdit, dirty]);

  const current = checked && checked.for === key ? checked : null;
  const checking = dirty && !current && !checkFailed;
  /** Unchanged: what the rules in force (or the waiting change) contradict now. Changed: the server's word on the draft. */
  const conflicts: CenterConflict[] = !view ? [] : dirty ? current?.conflicts ?? [] : view.pending?.conflicts ?? view.conflicts;
  const table: TodayTable | null = !view ? null : dirty ? current?.table ?? view.todayTable : view.todayTable;

  const send = async (method: 'PUT' | 'POST', body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      const answer = await apiJson<CenterAnswer>(CENTER_DOOR, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      take(answer.confirmationCenter);
      return true;
    } catch (e) {
      const refused = conflictsOf(e);
      if (refused) setChecked({ for: key, conflicts: refused, table: table! });
      setError(e instanceof Error ? e.message : 'تعذّر الحفظ');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!view || !draft) return;
    setNotice(null);
    // Last save wins — and the person saving is told when somebody else saved since this page was read.
    let somebody = false;
    try {
      somebody = (await apiJson<CenterAnswer>(CENTER_DOOR)).confirmationCenter.savedAt !== view.savedAt;
    } catch {
      somebody = false;
    }
    const seatsMoved = JSON.stringify(draft.seats) !== JSON.stringify(view.seats);
    const saved = await send('PUT', { settings: draft.settings, when, ...(seatsMoved ? { seats: draft.seats } : {}) });
    if (saved && somebody) setNotice(SOMEONE_SAVED_FIRST);
  };

  return {
    view,
    canEdit,
    failed,
    load,
    draft,
    setDraft,
    dirty,
    conflicts,
    table,
    checking,
    checkFailed: !!checkFailed,
    when,
    setWhen,
    busy,
    error,
    notice,
    save,
    discard: () => view && take(view),
    cancelPending: () => send('POST', { action: 'revert' }),
    revert: (version: number) => send('POST', { action: 'revert', version }),
  };
}
