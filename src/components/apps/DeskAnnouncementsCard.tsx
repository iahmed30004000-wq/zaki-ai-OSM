'use client';

import React, { useEffect, useState } from 'react';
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

const TITLE = 'تسليم ومرتجع المكاتب: مين بيسمع؟';

/** The card's three states: reading (a fixed-height placeholder, so the list under it does not jump), unreadable (said), and read. */
type Read = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; mode: DeskAnnounceMode };

export function DeskAnnouncementsCard() {
  const toast = useToast();
  const canManage = useCan('apps.manage');
  const canTrack = useCan('settings.tracking');
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    apiJson<Answer>(DOOR)
      .then((a) => live && setRead({ state: 'ready', mode: a.mode }))
      .catch(() => live && setRead({ state: 'failed' }));
    return () => {
      live = false;
    };
  }, []);

  if (read.state === 'loading') {
    return (
      <Card>
        <div aria-busy="true" aria-label={TITLE} className="min-h-[9.5rem]" />
      </Card>
    );
  }
  if (read.state === 'failed') {
    return (
      <Card>
        <CardHeader title={TITLE} />
        <CardContent>
          <p role="alert" className="text-note text-[var(--sys-destructive)]">
            ما قدرنا نقرا هالخيار هلّق — حدّث الصفحة بعد شوي.
          </p>
        </CardContent>
      </Card>
    );
  }
  const mode = read.mode;

  const choose = async (next: string) => {
    if (next === mode) return;
    setBusy(true);
    try {
      const saved = await apiJson<Answer>(DOOR, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: next }),
      });
      setRead({ state: 'ready', mode: saved.mode });
      toast.done(`انحفظ: ${DESK_ANNOUNCE_AR[saved.mode]}`);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title={TITLE}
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
        {!canManage && <p className="text-note text-[var(--sys-muted)]">بيغيّره بس صاحب صلاحية «تثبيت وتسجيل التطبيقات».</p>}
      </CardContent>
    </Card>
  );
}
