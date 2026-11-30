'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { apiJson } from '@/lib/api-client';
import type { CenterSettings, CenterWinback } from '@/lib/confirmation-center/settings-model';
import { WinbackRulesSection } from './WinbackRulesSection';

/**
 * «قواعد الاسترجاع لهالمتجر», beside the lost-orders list: `WinbackRulesSection` with a save of its own, through the confirmation
 * centre's ONE settings door (it reads the store's whole settings and sends them back with `winback` alone changed; that door judges the
 * contradictions and writes the audit row). Drawn only for whoever that door lets read it; on any failure it draws nothing.
 */
interface Answer {
  confirmationCenter: { settings: CenterSettings; pending: unknown | null };
  canEdit?: boolean;
}
interface Conflict {
  messageAr: string;
  scopeAr: string;
}

export function WinbackSettingsCard({ onSaved }: { onSaved?: () => void | Promise<void> } = {}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [draft, setDraft] = useState<CenterWinback | null>(null);
  const [dirty, setDirty] = useState(false);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);

  const load = useCallback(async () => {
    try {
      const a = await apiJson<Answer>('/api/settings/confirmation-center');
      if (!a?.confirmationCenter?.settings) return setAnswer(null);
      setAnswer(a);
      setDraft(a.confirmationCenter.settings.winback);
      setDirty(false);
    } catch {
      setAnswer(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!answer) return null;
  const { settings, pending } = answer.confirmationCenter;
  const canEdit = answer.canEdit === true && !pending;

  const save = async () => {
    setConflicts([]);
    try {
      await apiJson('/api/settings/confirmation-center', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { ...settings, winback: draft }, when: 'NOW' }),
      });
      toast.done('انحفظت قواعد الاسترجاع لهالمتجر');
      await load();
      await onSaved?.();
    } catch (e) {
      const found = (e as { data?: { conflicts?: Conflict[] } }).data?.conflicts;
      setConflicts(Array.isArray(found) ? found : []);
      toast.failed(e instanceof Error ? e.message : 'تعذّر الحفظ');
      throw e;
    }
  };

  return (
    <Card plain padding="sm">
      <CardContent className="p-0">
        <section className="space-y-3" aria-label="قواعد الاسترجاع لهالمتجر">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-note font-semibold text-[var(--sys-heading)]">قواعد الاسترجاع لهالمتجر</h2>
              <p className="text-note text-[var(--sys-muted-foreground)]">
                {settings.winback ? `بينزل بعد ${settings.winback.afterDays} يوم · ${settings.winback.reasons.length} أسباب · ${settings.winback.discounts.length} خصم عرض` : 'ما في قواعد خاصة — ماشي على قاعدة الشركة.'}
                {' بتنحفظ هلّق، وما بتشتغل إلا لما يكون مسار البنات الجديد شغّال بهالمتجر.'}
              </p>
            </div>
            <Button type="button" variant="secondary" size="sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? 'سكّر' : 'افتح'}
            </Button>
          </div>
          {open && (
            <>
              {pending ? <p className="text-note text-[var(--sys-warning)]">في تعديل على إعدادات المتجر ناطر وقته. عدّل من مركز القواعد.</p> : null}
              <WinbackRulesSection
                value={draft}
                canEdit={canEdit}
                onChange={(next) => {
                  setDraft(next);
                  setDirty(true);
                  setConflicts([]);
                }}
              />
              {conflicts.map((c) => (
                <p key={`${c.scopeAr}-${c.messageAr}`} role="alert" className="text-note text-[var(--sys-destructive)]">
                  {c.scopeAr}: {c.messageAr}
                </p>
              ))}
              {canEdit && (
                <Button type="button" className="min-h-11 w-full md:w-auto" disabled={!dirty} onClick={() => save()}>
                  احفظ قواعد الاسترجاع
                </Button>
              )}
            </>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
