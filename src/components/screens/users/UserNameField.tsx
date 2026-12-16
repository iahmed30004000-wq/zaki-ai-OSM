'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { RiLoader4Line, RiUserLine } from '@remixicon/react';
import { readEmployeeName } from '@/lib/employee-name';
import { apiFetch } from '@/lib/api-client';

/** The employee's name, correctable on their page. Saves through the `rename` action; the refusal is the server's sentence. */
export function UserNameField({
  userId,
  initial,
  canEdit,
  onSaved,
}: {
  userId: string;
  initial: string;
  canEdit: boolean;
  onSaved?: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch(`/api/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rename', name }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذّر الحفظ');
      const next: string = typeof json.user?.name === 'string' ? json.user.name : name.trim();
      setName(next);
      setSaved(next);
      onSaved?.(next);
      setMsg({ ok: true, text: 'حُفظ.' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر الحفظ' });
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      setBusy(false);
    }
  }

  const cleaned = readEmployeeName(name);
  const unchanged = cleaned.ok ? cleaned.name === saved : name.trim() === saved;

  return (
    <div className="rounded-lg bg-[var(--sys-surface)] px-3 py-2.5">
      <p className="flex items-center gap-1 text-note text-[var(--sys-muted)]"><RiUserLine className="h-4 w-4" /> الاسم</p>
      {canEdit ? (
        <div className="mt-1 flex items-center gap-1.5">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="اسم الموظف"
            className="h-11 md:h-8 min-w-0 flex-1 rounded-md border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 text-note font-bold text-[var(--sys-heading)] outline-none focus:border-[var(--sys-primary)]"
          />
          <Button size="sm" variant="secondary" onClick={save} disabled={busy || unchanged}>
            {busy ? <RiLoader4Line className="h-4 w-4 animate-spin" /> : 'حفظ الاسم'}
          </Button>
        </div>
      ) : (
        <p className="font-bold text-[var(--sys-heading)]">{saved}</p>
      )}
      {msg && <p className={`mt-1 text-note font-medium ${msg.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{msg.text}</p>}
    </div>
  );
}
