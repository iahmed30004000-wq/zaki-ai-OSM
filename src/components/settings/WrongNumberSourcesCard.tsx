'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { apiJson } from '@/lib/api-client';
import { MODERATOR_SOURCE, REPLIES_SYSTEM_SOURCE } from '@/lib/wrong-number-words';

/**
 * «رقم خاطئ» — WHICH SOURCES GO TO AN ISSUE (`wrong-number.ts`). The moderator and the replies system are two switches; any other source name is typed
 * in the box, comma separated. Everything not listed is rejected as «رقم خاطئ». Saved by whoever holds `settings.manage`; the server asks it again.
 */
interface View {
  canManage: boolean;
  sources: string[];
  defaults: string[];
  sentence: string;
}

const KNOWN: Array<{ value: string; label: string }> = [
  { value: MODERATOR_SOURCE, label: 'طلبات المودريتور' },
  { value: REPLIES_SYSTEM_SOURCE, label: 'طلبات نظام الردود' },
];

export function WrongNumberSourcesCard() {
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [known, setKnown] = useState<string[]>([]);
  const [others, setOthers] = useState('');
  const [busy, setBusy] = useState(false);

  const draw = (sources: string[]) => {
    const keep = KNOWN.map((k) => k.value);
    setKnown(sources.filter((s) => keep.includes(s)));
    setOthers(sources.filter((s) => !keep.includes(s)).join('، '));
  };

  const load = useCallback(async () => {
    try {
      const d = await apiJson<View>('/api/settings/wrong-number-sources');
      setView(d);
      draw(d.sources);
    } catch {
      setView(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!view) return null;
  const canManage = view.canManage;

  const typed = others.split(/[,،\n]/).map((s) => s.trim()).filter(Boolean);

  const save = async () => {
    setBusy(true);
    setSaid(null);
    try {
      const d = await apiJson<{ sources: string[] }>('/api/settings/wrong-number-sources', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sources: [...known, ...typed] }),
      });
      draw(d.sources);
      setSaid({ ok: true, text: 'انحفظ' });
    } catch (e) {
      setSaid({ ok: false, text: e instanceof Error ? e.message : 'تعذر الحفظ' });
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="رقم خاطئ — وين بيروح الطلب" subtitle={view.sentence} />
      <CardContent className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-[var(--sys-heading)]">المصادر اللي بترجع لصاحبها («رقم غلط — بانتظار التصحيح»)</legend>
          {KNOWN.map((k) => (
            <Checkbox
              key={k.value}
              label={k.label}
              checked={known.includes(k.value)}
              disabled={!canManage || busy}
              onChange={(on) => setKnown(on ? [...known, k.value] : known.filter((v) => v !== k.value))}
            />
          ))}
        </fieldset>
        <Input
          label="مصادر تانية (مفصولة بفاصلة)"
          value={others}
          disabled={!canManage || busy}
          helperText="الاسم متل ما هو مكتوب على الطلب. أي مصدر مش مكتوب هون بيتّرفض الطلب بسبب «رقم خاطئ»."
          onChange={(e) => setOthers(e.target.value)}
        />
        {said && (
          <p role="status" className={`text-note ${said.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{said.text}</p>
        )}
        {canManage ? (
          <Button onClick={save} disabled={busy}>
            احفظ
          </Button>
        ) : (
          <p className="text-note text-[var(--sys-muted-foreground)]">الحفظ للمالك فقط.</p>
        )}
      </CardContent>
    </Card>
  );
}
