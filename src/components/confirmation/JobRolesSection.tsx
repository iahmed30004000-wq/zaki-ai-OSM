'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input, Select } from '@/components/ui/Input';
import { Checkbox } from '@/components/ui/Checkbox';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { useAsk, useConfirm } from '@/components/ui/Confirm';
import { apiJson } from '@/lib/api-client';

/**
 * «أدوار المتجر والمناوبات» ON THE RULES PAGE (the owner, 29/11) — the open store's job roles, who holds each, and the
 * weekly schedule. A rule is written for a role instead of names; changing a role's people here changes whom its rules
 * reach, without touching any rule.
 *
 * It decides nothing: the lists, who is on shift now and every refusal are the server's
 * (`/api/confirmation/job-roles`). Part of the rules page's own card, never imported by the desk.
 */

export interface JobRole {
  id: string;
  name: string;
  isActive: boolean;
  members: { id: string; name: string }[];
  shifts: { weekday: number; from: string; to: string; userId: string; userName: string }[];
  onShiftNow: { id: string; name: string }[];
  usedBy: string[];
}
export interface JobRolesAnswer {
  roles: JobRole[];
  people: { id: string; name: string }[];
  weekdays: string[];
  canEdit: boolean;
}

const DOOR = '/api/confirmation/job-roles';
export const ROLES_TITLE = 'أدوار المتجر والمناوبات';
export const ROLES_HINT = 'الدور ما بيعطي صلاحية — بس بيقول القاعدة على مين. القواعد المكتوبة لدور بتلحق أي تغيير هون لحالها.';
export const NO_ROLES_YET = 'ما في أدوار لهالمتجر لسا.';

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const namesOf = (list: { name: string }[]) => list.map((p) => p.name).join('، ');

export function JobRolesSection({ onChanged }: { onChanged?: () => unknown }) {
  const [answer, setAnswer] = useState<JobRolesAnswer | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<JobRole | null>(null);
  const ask = useAsk();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setFailed(null);
    try {
      setAnswer(await apiJson<JobRolesAnswer>(DOOR));
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'تعذّر التحميل');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const changed = async () => {
    await load();
    await onChanged?.();
  };
  const send = async (url: string, init: ReturnType<typeof json>) => {
    setError(null);
    try {
      await apiJson(url, init);
      await changed();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر الحفظ');
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    }
  };

  const create = async () => {
    const name = await ask({ title: 'دور جديد', input: { label: 'اسم الدور (متل: تأكيد، مرتجعات، مشرفة)', initial: '', required: true, maxLength: 40 }, confirmLabel: 'أنشئ الدور' });
    if (name !== null) await send(DOOR, json('POST', { name }));
  };
  const toggle = async (r: JobRole) => {
    if (r.isActive) {
      const yes = await confirm({ title: `توقيف دور «${r.name}»؟`, body: 'الدور الموقوف ما بيمسك حدا. ما بينحذف — بتقدر ترجّعه.', confirmLabel: 'وقّفه', tone: 'danger' });
      if (!yes) return;
    }
    await send(`/api/confirmation/job-roles/${encodeURIComponent(r.id)}`, json('PATCH', { action: r.isActive ? 'stop' : 'start' }));
  };

  return (
    <section className="space-y-2 border-t border-[var(--sys-border)] pt-4" aria-label={ROLES_TITLE} data-job-roles>
      <h4 className="text-sm font-semibold text-[var(--sys-heading)]">{ROLES_TITLE}</h4>
      <p className="text-note text-[var(--sys-muted-foreground)]">{ROLES_HINT}</p>
      {failed && <LoadFailed message={failed} onRetry={() => void load()} />}
      {error && (
        <p className="text-sm text-[var(--sys-destructive)]" role="alert" data-roles-error>
          {error}
        </p>
      )}
      {answer && answer.roles.length === 0 && <p className="text-sm text-[var(--sys-muted-foreground)]">{NO_ROLES_YET}</p>}
      {answer && (
        <ul className="divide-y divide-[var(--sys-border)]">
          {answer.roles.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 py-3 md:flex-row md:items-start md:justify-between" data-job-role={r.id}>
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-[var(--sys-foreground)] break-words">
                  {r.name}
                  {!r.isActive && <span className="text-note text-[var(--sys-muted-foreground)]"> · موقوف</span>}
                </p>
                <p className="text-note text-[var(--sys-foreground)] break-words">{r.members.length ? `أصحاب الدور: ${namesOf(r.members)}` : 'ما حدا حامل هالدور'}</p>
                {r.shifts.map((s) => (
                  <p key={`${s.weekday}|${s.from}|${s.to}|${s.userId}`} className="text-note text-[var(--sys-muted-foreground)] break-words">
                    {`${answer.weekdays[s.weekday]} ${s.from}–${s.to}: ${s.userName}`}
                  </p>
                ))}
                {r.shifts.length > 0 && (
                  <p className="text-note text-[var(--sys-muted-foreground)]">{r.onShiftNow.length ? `على المناوبة هلق: ${namesOf(r.onShiftNow)}` : 'ما حدا على المناوبة هلق'}</p>
                )}
                {r.usedBy.length > 0 && <p className="text-note text-[var(--sys-muted-foreground)] break-words">{`بقواعد: ${r.usedBy.join('، ')}`}</p>}
              </div>
              {answer.canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  {r.isActive && (
                    <Button variant="secondary" size="sm" onClick={() => setEditing(r)}>
                      عدّل
                    </Button>
                  )}
                  <Button variant={r.isActive ? 'danger' : 'secondary'} size="sm" onClick={() => toggle(r)}>
                    {r.isActive ? 'وقّفه' : 'رجّعه'}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {answer?.canEdit && (
        <Button variant="secondary" size="sm" onClick={() => create()}>
          دور جديد
        </Button>
      )}
      {editing && answer && (
        <RoleDialog
          answer={answer}
          role={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await changed();
          }}
        />
      )}
    </section>
  );
}

interface ShiftDraft {
  weekday: string;
  from: string;
  to: string;
  userId: string;
}

function RoleDialog({ answer, role, onClose, onSaved }: { answer: JobRolesAnswer; role: JobRole; onClose: () => void; onSaved: () => unknown }) {
  const [name, setName] = useState(role.name);
  const [memberIds, setMemberIds] = useState<string[]>(role.members.map((m) => m.id));
  const [shifts, setShifts] = useState<ShiftDraft[]>(role.shifts.map((s) => ({ weekday: String(s.weekday), from: s.from, to: s.to, userId: s.userId })));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The desk now, plus whoever the role already holds (a stopped colleague may stay until she is taken off).
  const everyone = [...answer.people];
  for (const p of [...role.members, ...role.shifts.map((s) => ({ id: s.userId, name: s.userName }))]) {
    if (!everyone.some((x) => x.id === p.id)) everyone.push(p);
  }
  const line = (i: number, patch: Partial<ShiftDraft>) => setShifts((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiJson(`/api/confirmation/job-roles/${encodeURIComponent(role.id)}`, json('PATCH', { action: 'save', name, memberIds, shifts: shifts.map((s) => ({ ...s, weekday: Number(s.weekday) })) }));
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر الحفظ');
      throw e; // the button says what the door said (AU-F05-1)
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`دور «${role.name}»`}
      subtitle="مين حامل الدور، ومين بيمسك مناوبته كل أسبوع."
      footer={
        <Button disabled={busy} onClick={() => save()}>
          احفظ
        </Button>
      }
    >
      <div className="space-y-4" dir="rtl" data-role-dialog>
        {error && (
          <p className="text-sm text-[var(--sys-destructive)]" role="alert">
            {error}
          </p>
        )}
        <Input label="اسم الدور" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <div className="space-y-1">
          <p className="text-sm font-medium text-[var(--sys-foreground)]">أصحاب الدور</p>
          <ul className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
            {everyone.map((p) => (
              <li key={p.id}>
                <Checkbox label={p.name} checked={memberIds.includes(p.id)} onChange={(on) => setMemberIds((x) => (on ? [...x, p.id] : x.filter((u) => u !== p.id)))} />
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--sys-foreground)]">المناوبات الأسبوعية (بتوقيت المتجر)</p>
          {shifts.map((s, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-shift-line>
              <Select label="اليوم" value={s.weekday} onChange={(e) => line(i, { weekday: e.target.value })} options={answer.weekdays.map((d, n) => ({ value: String(n), label: d }))} />
              <Input label="من" type="time" value={s.from} onChange={(e) => line(i, { from: e.target.value })} />
              <Input label="لـ" type="time" value={s.to} onChange={(e) => line(i, { to: e.target.value })} />
              <Select label="مين" value={s.userId} onChange={(e) => line(i, { userId: e.target.value })} options={[{ value: '', label: 'اختار' }, ...everyone.map((p) => ({ value: p.id, label: p.name }))]} />
              <Button variant="secondary" size="sm" onClick={() => setShifts((all) => all.filter((_, j) => j !== i))}>
                شيل السطر
              </Button>
            </div>
          ))}
          <Button variant="secondary" size="sm" onClick={() => setShifts((all) => [...all, { weekday: '0', from: '', to: '', userId: '' }])}>
            زيد مناوبة
          </Button>
        </div>
      </div>
    </Modal>
  );
}
