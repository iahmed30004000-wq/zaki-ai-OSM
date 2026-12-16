'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { apiJson } from '@/lib/api-client';
import { useCan } from '@/hooks/useCan';

/**
 * «أرقام اللعبة» — THE OWNER'S NUMBERS THAT THE CODE USED TO LOCK (`game-numbers.ts`). One card, every field with its plain Arabic label, the number it has today as its
 * default, the range the server accepts, and a «رجّع» that puts the default back in the box. It types no number: the labels, defaults and ranges arrive from
 * `GET /api/settings/game-numbers`. Seen by whoever opens the page; saved by whoever holds `confirmation.rules_edit` (the server asks it again).
 */
interface Field {
  key: string;
  label: string;
  hint: string;
  unit: string;
  group: string;
  default: number;
  min: number;
  max: number;
}
interface Answer {
  numbers: Record<string, number>;
  defaults: Record<string, number>;
  fields: Field[];
}
const DOOR = '/api/settings/game-numbers';

export function GameNumbersCard() {
  const canEdit = useCan('confirmation.rules_edit');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ field: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const take = useCallback((a: Answer) => {
    setAnswer(a);
    setDraft(Object.fromEntries(Object.entries(a.numbers).map(([k, v]) => [k, String(v)])));
  }, []);

  const load = useCallback(async () => {
    setFailed(null);
    try {
      take((await apiJson<{ gameNumbers: Answer }>(DOOR)).gameNumbers);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'تعذّر التحميل');
    }
  }, [take]);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) return <LoadFailed message={failed} onRetry={() => void load()} />;
  if (!answer) return null;

  const save = async () => {
    setBusy(true);
    setRefusal(null);
    setNotice(null);
    try {
      const numbers = Object.fromEntries(answer.fields.map((f) => [f.key, draft[f.key] === '' ? Number.NaN : Number(draft[f.key])]));
      const out = await apiJson<{ gameNumbers: Answer }>(DOOR, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ numbers }) });
      take(out.gameNumbers);
      setNotice('انحفظت الأرقام.');
    } catch (e) {
      const data = (e as { data?: { field?: unknown } }).data;
      setRefusal({ field: typeof data?.field === 'string' ? data.field : '', message: e instanceof Error ? e.message : 'تعذّر الحفظ' });
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      setBusy(false);
    }
  };

  const groups = answer.fields.reduce<Record<string, Field[]>>((acc, f) => ({ ...acc, [f.group]: [...(acc[f.group] ?? []), f] }), {});

  return (
    <Card>
      <CardHeader
        title="أرقام اللعبة"
        subtitle="أرقام كانت مكتوبة بالكود وهلّق إلك تعدّلها. كل رقم بيظهر معو قيمتو الحالية الافتراضية والمدى المسموح. إذا ما غيّرت شي، الشغل زي ما هو بالظبط."
      />
      <CardContent className="space-y-4">
        {Object.entries(groups).map(([group, fields]) => (
          <fieldset key={group} className="space-y-3" data-game-numbers-group>
            <legend className="text-sm font-semibold">{group}</legend>
            {fields.map((f) => (
              <div key={f.key} className="space-y-1" data-game-number={f.key}>
                <div className="flex flex-wrap items-end gap-2">
                  <Input
                    label={`${f.label} (${f.unit})`}
                    type="number"
                    inputMode="numeric"
                    min={f.min}
                    max={f.max}
                    value={draft[f.key] ?? ''}
                    disabled={!canEdit || busy}
                    onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                    helperText={`${f.hint} الافتراضي ${f.default} · من ${f.min} لـ${f.max}`}
                    error={refusal?.field === f.key ? refusal.message : undefined}
                  />
                  <Button variant="secondary" size="sm" disabled={!canEdit || busy || draft[f.key] === String(f.default)} onClick={() => setDraft({ ...draft, [f.key]: String(f.default) })} data-reset={f.key}>
                    رجّع للافتراضي
                  </Button>
                </div>
              </div>
            ))}
          </fieldset>
        ))}
        {refusal && refusal.field === '' && <p className="text-note text-[var(--sys-destructive)]">{refusal.message}</p>}
        {notice && <p className="text-note text-[var(--sys-muted-foreground)]">{notice}</p>}
        {canEdit ? (
          <Button disabled={busy} onClick={() => save()}>
            احفظ الأرقام
          </Button>
        ) : (
          <p className="text-note text-[var(--sys-muted)]">بيعدّلها بس صاحب صلاحية «تعديل قواعد مركز التأكيد وإرجاع نسخها».</p>
        )}
      </CardContent>
    </Card>
  );
}
