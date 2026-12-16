'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { apiJson } from '@/lib/api-client';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';
import { DESK_ANNOUNCE_AR, DESK_ANNOUNCE_MODES, type DeskAnnounceMode } from '@/lib/apps/desk-announce-mode';

/**
 * «تسليم ومرتجع المكاتب: مين بيسمع؟» — THE COMPANY'S ANSWER TO D-16 (F-20, `lib/apps/desk-announce.ts`).
 *
 * On «التطبيقات المثبتة», beside the log of what was sent: the question is «who hears it?», and this is where the owner looks at who
 * hears what. Three answers, the three of D-16. OFF («ما حدا») is the desks exactly as they are today. Seen by whoever opens the page;
 * turned by whoever manages the apps (`apps.manage`), and the third answer also by the tracking key — the server asks both again.
 */
interface Answer {
  mode: DeskAnnounceMode;
}

const DOOR = '/api/settings/desk-announcements';

export function DeskAnnouncementsCard() {
  const toast = useToast();
  const canManage = useCan('apps.manage');
  const canTrack = useCan('settings.tracking');
  const [mode, setMode] = useState<DeskAnnounceMode | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setMode((await apiJson<Answer>(DOOR)).mode);
    } catch {
      setMode(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!mode) return null;

  const choose = async (next: string) => {
    if (next === mode) return;
    setBusy(true);
    try {
      const saved = await apiJson<Answer>(DOOR, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: next }),
      });
      setMode(saved.mode);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="تسليم ومرتجع المكاتب: مين بيسمع؟"
        subtitle={
          <>
            لما ينسجّل تسليم أو مرتجع من «متابعة الشحن» أو «المرتجعات» أو من كشف شركة الشحن، مين بيوصله الخبر — متل ما بيوصل من نافذة الطلب.
            <br />
            «ما حدا» = الشغل زي ما هو اليوم.
          </>
        }
      />
      <CardContent className="space-y-2">
        <Segmented
          aria-label="مين بيسمع"
          value={mode}
          onChange={(v) => void choose(v)}
          disabled={!canManage || busy}
          options={DESK_ANNOUNCE_MODES.map((m) => ({
            value: m,
            label: DESK_ANNOUNCE_AR[m],
            disabled: m === 'APPS_AND_CONVERSIONS' && !canTrack,
          }))}
        />
        {!canManage && <p className="text-xs text-[var(--sys-muted)]">بيغيّره بس صاحب صلاحية «تثبيت وتسجيل التطبيقات».</p>}
      </CardContent>
    </Card>
  );
}
