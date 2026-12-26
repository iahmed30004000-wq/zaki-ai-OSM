'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { apiJson } from '@/lib/api-client';
import { AREA_SUGGESTION_MIN_CHARS, PICK_GOVERNORATE_FIRST_AR } from '@/lib/delivery-area-words';
import type { SaveResult } from '../InlineOrderEdit';
import { SaveLine } from './SaveLine';

/**
 * المنطقة (card v2, Part 5). Suggestions after 2 characters, at most 8 rows of at least 44px, from `fill-hints` (Basha's list in Syria, the store's list or earlier areas in Jordan).
 * With no governorate the list is one disabled row «اختاري المحافظة أول». Picking a row saves it; typing again clears the saved value until a row is picked (or, for free text, until the box
 * loses focus). The door decides what is accepted — a list that does not hold the text answers «ما في منطقة بهالاسم عند شركة الشحن» and the box keeps what she typed.
 */
interface Hints {
  rows: { name: string; ref: string | null }[];
  noticeAr: string | null;
}
const DEBOUNCE_MS = 250;

export function AreaField({
  orderId,
  area,
  hasGovernorate,
  save,
}: {
  orderId: string;
  area: string | null;
  hasGovernorate: boolean;
  save: (patch: { deliveryArea: string | null }) => Promise<SaveResult>;
}) {
  const [text, setText] = useState(area ?? '');
  const [saved, setSaved] = useState(area ?? '');
  const [hints, setHints] = useState<Hints | null>(null);
  const [said, setSaid] = useState<SaveResult | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const asked = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  const write = async (value: string) => {
    const next = value.trim();
    if (next === saved.trim()) return;
    const res = await save({ deliveryArea: next === '' ? null : next });
    setSaid(res);
    if (res.ok) {
      setSaved(next);
      setHints(null);
    }
  };

  const type = (value: string) => {
    setText(value);
    setSaid(null);
    clearTimeout(timer.current);
    if (!hasGovernorate) {
      setHints({ rows: [], noticeAr: PICK_GOVERNORATE_FIRST_AR });
      return;
    }
    if (value.trim().length < AREA_SUGGESTION_MIN_CHARS) {
      setHints(null);
      return;
    }
    const mine = ++asked.current;
    timer.current = setTimeout(async () => {
      try {
        const got = await apiJson<Hints>(`/api/orders/${orderId}/fill-hints?kind=area&q=${encodeURIComponent(value.trim())}`);
        if (mine === asked.current) setHints(got);
      } catch {
        if (mine === asked.current) setHints(null);
      }
    }, DEBOUNCE_MS);
  };

  return (
    <div data-field="AREA" className="space-y-1">
      <Input
        label="المنطقة"
        value={text}
        placeholder="اكتبي حرفين على الأقل"
        autoComplete="off"
        onChange={(e) => type(e.target.value)}
        onBlur={(e) => void write(e.target.value)}
      />
      {hints && (hints.rows.length > 0 || hints.noticeAr) && (
        <ul data-area-suggestions className="space-y-1">
          {hints.rows.map((r) => (
            <li key={`${r.ref ?? ''}${r.name}`}>
              <Button
                type="button"
                variant="secondary"
                className="w-full justify-start"
                // keeps the focus in the box, so the blur save does not run before the pick
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setText(r.name);
                  void write(r.name);
                }}
              >
                {r.name}
              </Button>
            </li>
          ))}
          {hints.rows.length === 0 && hints.noticeAr && (
            <li>
              <Button type="button" variant="quiet" disabled className="w-full justify-start">
                {hints.noticeAr}
              </Button>
            </li>
          )}
        </ul>
      )}
      <SaveLine said={said} />
    </div>
  );
}
