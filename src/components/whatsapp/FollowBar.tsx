'use client';

import React, { useState } from 'react';
import { RiEyeLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/Confirm';
import { screenApi as crmApi } from '@/lib/screen-api';
import { listTime } from './chat-model';

/**
 * «أنا بتابعها» (the owner, 17/12) — who follows the open conversation, since when, and her press.
 *
 * The follower is the conversation's assignee (`assignedUserId`): «أنا بتابعها» puts the person who pressed it there, «اتركها»
 * takes her off. Somebody else's conversation shows her name and the time; only a holder of `whatsapp.assign` is offered to take
 * it over — after she says yes, because her colleague stops hearing about it and is told so (the server refuses everybody else with
 * «بتتابعها …», and says so here). Without `whatsapp.send` the line is read-only. The inbox keys it by the conversation; a refusal
 * belongs to the follower it was about and is not shown once the follower changes.
 * Her follow brings her the notices of the customer's new messages (`whatsapp/following.ts`).
 */
export interface Following {
  assignedUserId?: string | null;
  assignedAt?: string | null;
  assignedTo?: { id: string; name: string } | null;
}

/** «بتتابعها سارة من 10:30» — the words the head and the list row share. */
export function followWords(c: Following, meId: string | null | undefined): string | null {
  if (!c.assignedUserId) return null;
  const since = c.assignedAt ? listTime(c.assignedAt) : '';
  const who = c.assignedUserId === meId ? 'إنتِ بتتابعيها' : `بتتابعها ${c.assignedTo?.name || 'موظفة'}`;
  return since ? `${who} من ${since}` : who;
}

export function FollowBar({
  conversationId,
  following,
  meId,
  canSend,
  canAssign,
  onChange,
}: {
  conversationId: string;
  following: Following;
  meId: string | null | undefined;
  canSend: boolean;
  canAssign: boolean;
  onChange: (next: Following) => void;
}) {
  const confirm = useConfirm();
  const follower = following.assignedUserId ?? null;
  // The refusal is kept with the follower it was about: when the follower changes (a poll, «مُسندة إلى») it is no longer true.
  const [refusal, setRefusal] = useState<{ follower: string | null; text: string } | null>(null);
  const error = refusal && refusal.follower === follower ? refusal.text : null;
  const mine = !!follower && follower === meId;
  const other = !!follower && !mine;
  const words = followWords(following, meId) ?? 'ما حدا بيتابعها';

  const press = async (follow: boolean) => {
    if (follow && other) {
      const yes = await confirm({
        title: `تاخدي المحادثة من ${following.assignedTo?.name || 'زميلتك'}؟`,
        body: 'ما عاد توصلها رسايل الزبون، وبيوصلها إشعار إنك أخدتيها.',
        confirmLabel: 'أنا بتابعها',
      });
      if (!yes) return;
    }
    setRefusal(null);
    try {
      const d = (await crmApi(`/api/whatsapp/conversations/${conversationId}/follow`, {
        method: 'POST',
        body: JSON.stringify({ follow }),
      })) as Following;
      onChange({ assignedUserId: d.assignedUserId ?? null, assignedAt: d.assignedAt ?? null, assignedTo: d.assignedTo ?? null });
    } catch (e) {
      setRefusal({ follower, text: (e instanceof Error && e.message) || 'تعذّر تغيير المتابعة' });
      throw e; // the button shakes: a refusal is never a tick
    }
  };

  return (
    <div className="wa-assign" role="group" aria-label="متابعة المحادثة">
      <RiEyeLine className="w-4 h-4 shrink-0 text-[var(--sys-muted-foreground)]" aria-hidden="true" />
      <span className="flex-1 min-w-0 text-note text-[var(--sys-muted-foreground)]" data-testid="wa-follow-words">
        {error ? <span role="alert" className="text-[var(--sys-destructive)]">{error}</span> : words}
      </span>
      {canSend && (mine ? (
        <Button variant="quiet" size="sm" className="shrink-0" onClick={() => press(false)}>
          اتركها
        </Button>
      ) : !other || canAssign ? (
        <Button variant="secondary" size="sm" className="shrink-0" onClick={() => press(true)}>
          أنا بتابعها
        </Button>
      ) : null)}
    </div>
  );
}
