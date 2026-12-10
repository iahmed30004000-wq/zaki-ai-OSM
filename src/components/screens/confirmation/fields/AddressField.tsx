'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiJson } from '@/lib/api-client';
import { ADDRESS_MIN_CHARS, addressIsValid } from '@/lib/required-before-confirm';
import type { SaveResult } from '../InlineOrderEdit';
import { SaveLine } from './SaveLine';

/**
 * العنوان (card v2, Part 5): a two-row box, valid at five characters, saved 600 ms after the typing stops and on blur. Under it, when this customer has an earlier DELIVERED order in the
 * store, a dashed blue button «من طلبه القديم المسلَّم (<number>): <address> — استعمليه» — one tap fills the box and saves. No such order: nothing is drawn.
 */
const DEBOUNCE_MS = 600;

export function AddressField({
  orderId,
  address,
  save,
}: {
  orderId: string;
  address: string | null;
  save: (patch: { customerAddress: string }) => Promise<SaveResult>;
}) {
  const [text, setText] = useState(address ?? '');
  const saved = useRef((address ?? '').trim());
  const [said, setSaid] = useState<SaveResult | null>(null);
  const [suggestion, setSuggestion] = useState<{ orderNumber: string; address: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Typed and not yet sent: sent when the card goes away rather than dropped. */
  const unsent = useRef<string | null>(null);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  useEffect(() => {
    let live = true;
    apiJson<{ suggestion: { orderNumber: string; address: string } | null }>(`/api/orders/${orderId}/fill-hints?kind=address`)
      .then((r) => live && setSuggestion(r.suggestion))
      .catch(() => undefined);
    return () => {
      live = false;
      clearTimeout(timer.current);
      const pending = unsent.current?.trim();
      unsent.current = null;
      if (pending && pending !== saved.current && addressIsValid(pending)) void saveRef.current({ customerAddress: pending });
    };
  }, [orderId]);

  const write = async (value: string) => {
    clearTimeout(timer.current);
    unsent.current = null;
    const next = value.trim();
    if (next === saved.current || !addressIsValid(next)) return;
    const res = await saveRef.current({ customerAddress: next });
    setSaid(res);
    if (res.ok) saved.current = next;
  };

  const type = (value: string) => {
    setText(value);
    setSaid(null);
    clearTimeout(timer.current);
    unsent.current = value;
    timer.current = setTimeout(() => void write(value), DEBOUNCE_MS);
  };

  const tooShort = text.trim().length > 0 && !addressIsValid(text);
  const fieldId = React.useId();
  return (
    <div data-field="ADDRESS" className="space-y-1">
      <label htmlFor={fieldId} className="block text-note font-medium text-[var(--sys-heading)]">
        العنوان
      </label>
      <textarea
        id={fieldId}
        rows={2}
        value={text}
        dir="auto"
        placeholder="الشارع، أقرب معلم، رقم العمارة"
        onChange={(e) => type(e.target.value)}
        onBlur={(e) => void write(e.target.value)}
        className="block w-full min-h-11 rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 py-2 text-base text-[var(--sys-foreground)]"
      />
      {tooShort && <p className="text-note text-[var(--sys-muted-foreground)]">لازم {ADDRESS_MIN_CHARS} أحرف على الأقل.</p>}
      {suggestion && text.trim() !== suggestion.address && (
        <Button
          type="button"
          variant="quiet"
          data-address-suggestion
          className="h-auto w-full justify-start whitespace-normal border-dashed border-[var(--sys-primary)] py-2 text-start text-note text-[var(--sys-primary)]"
          onClick={() => {
            setText(suggestion.address);
            void write(suggestion.address);
          }}
        >
          من طلبه القديم المسلَّم ({suggestion.orderNumber}): {suggestion.address} — استعمليه
        </Button>
      )}
      <SaveLine said={said} />
    </div>
  );
}
