'use client';

import { ModeIndicatorGate } from '@/components/confirmation/distribution/ModeIndicatorGate';
import React, { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PageShell } from '@/components/ui/PageShell';
import { routeLabel } from '@/lib/route-registry';
import { RiLoader4Line } from '@remixicon/react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { PullPanel, useQueue } from '@/components/confirmation/PullPanel';
import { QueueHealthBoard } from '@/components/screens/QueueHealthBoard';
import { QueueBaskets, basketCards } from '@/components/confirmation/queue/QueueBaskets';

/**
 * /confirmation/queue — THE SUPERVISOR'S VIEW OF THE POOL.
 *
 * An agent no longer comes here: «اسحب الطلب التالي» sits at the top of
 * «طلباتي», where she works, so pulling does not send her anywhere (and the
 * menu does not offer her this page — the registry gives it to
 * `confirmation.supervise` alone, and the page sends anybody else to
 * «طلباتي»). What stays is what only a supervisor needs: the same counter and
 * the rows behind it, which are the same data. A supervisor who ALSO pulls
 * finds the button on the panel, and pressing it takes her to what she pulled.
 */

export function ConfirmationQueueScreen() {
  const router = useRouter();
  const queue = useQueue(true);
  const { data } = queue;
  // Which baskets are open. All closed on arrival; a card of the numbers opens ITS basket (and brings it into view), a header toggles its own.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback((key: string) => setOpened((cur) => (cur.has(key) ? new Set([...cur].filter((k) => k !== key)) : new Set(cur).add(key))), []);
  const open = useCallback((key: string) => {
    setOpened((cur) => new Set(cur).add(key));
    // After the section has drawn open: bring it into view (the phone's list is long).
    setTimeout(() => document.querySelector(`[data-basket="${key}"]`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 0);
  }, []);

  if (!data) {
    // The first load failed: say so, with a way to ask again — never a spinner that turns forever (LoadFailed.tsx).
    if (queue.error) {
      return <LoadFailed message={queue.error} onRetry={() => void queue.reload()} />;
    }
    return (
      <div className="flex items-center justify-center gap-2 text-[var(--sys-muted-foreground)] text-sm py-16">
        <RiLoader4Line className="w-4 h-4 animate-spin" /> جارٍ التحميل…
      </div>
    );
  }

  return (
    // The frame (R8e): `max-w-3xl` is the shell's `narrow`; the header is the one PageShell draws, with the same registry name.
    <PageShell title={routeLabel('/confirmation/queue')} width="narrow">
      <ModeIndicatorGate />
      <PullPanel
        queue={queue}
        onPulled={() => router.push('/confirmation/mine')}
        onBasket={(key) => (key === 'issues' ? router.push('/confirmation/distribution') : open(key))}
      />

      {data.supervise && <QueueHealthBoard />}

      {data.supervise && <QueueBaskets cards={basketCards(data)} opened={opened} onToggle={toggle} />}
    </PageShell>
  );
}
