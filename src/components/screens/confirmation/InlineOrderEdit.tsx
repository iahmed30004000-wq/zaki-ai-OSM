'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RiCheckLine } from '@remixicon/react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

/**
 * «تعديل الطلب» — THE FIELDS THE ORDER WINDOW ALREADY LETS HER EDIT, OPEN UNDER THE BUTTONS (card v2, Part 4). No modal on a phone.
 *
 * The second number and the note for the courier: two inputs of 16px (so iOS does not zoom), 44px high, each saved 600 ms after the typing stops and on blur through the ordinary
 * order PATCH the screen hands in (`save` — the screen adds `expectedVersion`, and the door keeps asking for the logged contact and every other guard it always asked). A save says
 * «✓ انحفظ — <field>» in green; a failure says «ما انحفظ — جرّبي كمان مرة» in red and the field keeps what she typed. The offer keeps its own door (the order window: the price follows
 * the offer there, under `orders.edit` and the price rules) — a link opens it, nothing here moves a figure.
 */

export type SaveResult = { ok: true } | { ok: false; message?: string };

const FIELDS = [
  { key: 'customerAltPhone', label: 'رقم تاني', placeholder: 'رقم تاني بيرد عليه الزبون', dir: 'ltr' as const, inputMode: 'tel' as const },
  { key: 'customerNotes', label: 'ملاحظة للمندوب', placeholder: 'مثلاً: اتصل قبل ما توصل', dir: 'auto' as const, inputMode: 'text' as const },
] as const;

type FieldKey = (typeof FIELDS)[number]['key'];

export const SAVE_FAILED_WORDS = 'ما انحفظ — جرّبي كمان مرة';
const DEBOUNCE_MS = 600;

export function InlineOrderEdit({
  altPhone,
  notes,
  save,
  onOpenFull,
}: {
  altPhone: string | null;
  notes: string | null;
  /** The screen's PATCH of this order: one field at a time. */
  save: (patch: Partial<Record<FieldKey, string | null>>) => Promise<SaveResult>;
  /** The full order window (offer, lines, price): its own door. */
  onOpenFull: () => void;
}) {
  const [values, setValues] = useState<Record<FieldKey, string>>({ customerAltPhone: altPhone ?? '', customerNotes: notes ?? '' });
  const [said, setSaid] = useState<{ field: FieldKey; ok: boolean; message?: string } | null>(null);
  /** What she typed and the timer has not sent yet — sent when the card goes away (the next order), never dropped. */
  const unsent = useRef<Partial<Record<FieldKey, string>>>({});
  const saved = useRef<Record<FieldKey, string>>({ customerAltPhone: altPhone ?? '', customerNotes: notes ?? '' });
  const timers = useRef<Partial<Record<FieldKey, ReturnType<typeof setTimeout>>>>({});
  // The latest `save`: the screen re-reads the order's version after each save, and a timer set before it must not send the old one.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  useEffect(() => {
    const t = timers.current;
    const waiting = unsent.current;
    const savedNow = saved.current;
    return () => {
      for (const k of Object.keys(t) as FieldKey[]) clearTimeout(t[k]);
      // The card is going away with typing the timer has not sent: send it now through the screen's chain (a save in flight is waited for) instead of dropping it.
      for (const k of Object.keys(waiting) as FieldKey[]) {
        const value = (waiting[k] ?? '').trim();
        if (value !== savedNow[k].trim()) void saveRef.current({ [k]: value === '' ? null : value });
      }
    };
  }, []);

  const flush = async (key: FieldKey, value: string) => {
    clearTimeout(timers.current[key]);
    delete unsent.current[key];
    if (value.trim() === saved.current[key].trim()) return;
    const res = await saveRef.current({ [key]: value.trim() === '' ? null : value.trim() });
    if (res.ok) {
      saved.current[key] = value.trim();
      setSaid({ field: key, ok: true });
    } else {
      setSaid({ field: key, ok: false, message: res.message });
    }
  };

  const type = (key: FieldKey, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    clearTimeout(timers.current[key]);
    unsent.current[key] = value;
    timers.current[key] = setTimeout(() => void flush(key, value), DEBOUNCE_MS);
  };

  const labelOf = (key: FieldKey) => FIELDS.find((f) => f.key === key)!.label;

  return (
    <section data-inline-edit aria-label="تعديل الطلب" className="space-y-3 rounded-lg border border-[var(--sys-border)] p-3">
      {FIELDS.map((f) => (
        <Input
          key={f.key}
          label={f.label}
          value={values[f.key]}
          dir={f.dir}
          inputMode={f.inputMode}
          placeholder={f.placeholder}
          onChange={(e) => type(f.key, e.target.value)}
          onBlur={(e) => void flush(f.key, e.target.value)}
        />
      ))}
      {said && (
        <p
          role="status"
          data-save-line={said.ok ? 'ok' : 'failed'}
          className={`flex items-center gap-1 text-note ${said.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}
        >
          {said.ok ? (
            <>
              <RiCheckLine className="w-4 h-4" aria-hidden />
              {`انحفظ — ${labelOf(said.field)}`}
            </>
          ) : (
            said.message ? `${SAVE_FAILED_WORDS} — ${said.message}` : SAVE_FAILED_WORDS
          )}
        </p>
      )}
      <Button variant="quiet" onClick={onOpenFull}>
        تغيير العرض أو القطع — افتح الطلب كامل
      </Button>
    </section>
  );
}
