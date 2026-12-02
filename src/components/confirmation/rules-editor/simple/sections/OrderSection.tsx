'use client';

import React from 'react';
import { LoadFailed } from '@/components/ui/LoadFailed';
import type { CenterConflict } from '../order/types';
import { SaveBar } from '@/components/confirmation/rules/SaveBar';
import { useCenter } from '@/components/confirmation/rules/useCenter';
import { ORDER_BLOCK_IDS, OrderEditors } from '../order/OrderEditors';
import styles from '../order/order.module.css';

/** The block a server refusal is about: the plan's are the plan's; the team's and the forced hours' follow the order of the roles. Anything else has no block here. */
const BLOCK_OF: Partial<Record<CenterConflict['section'], string>> = { plan: ORDER_BLOCK_IDS.plan, team: ORDER_BLOCK_IDS.roles, forced: ORDER_BLOCK_IDS.roles };

/**
 * THE ORDER SECTION OF THE SIMPLE EDITOR (RE3e — replaces the RE3a stub whole): «ترتيب السحب», «الأدوار وقواعد كل دور» and خطة «لا رد», each reordered by dragging (`order/`).
 *
 * IT IS THE OLD PAGE'S DRAFT AND THE OLD PAGE'S SAVE, NOT A SECOND ONE: `useCenter()` loads the store's rules from the one door (`/api/settings/confirmation-center`), keeps the draft,
 * asks the server's check after every change and saves through the same door; `SaveBar` is the old page's bar — «ما في تعارض» or the server's list, «احفظ» shut while anything is
 * wrong, «إيمتى بتسري», «تراجع عن التعديل». Whoever may only read (the supervisor, or a store the page cannot read) sees the three orders and gets no grip and no bar.
 */
export function OrderSection() {
  const center = useCenter();
  const { view, draft, canEdit } = center;
  const ready = !!view && !!draft;
  const editable = ready && canEdit && !view.unreadable;

  if (center.failed) return <LoadFailed message={center.failed} onRetry={() => void center.load()} />;
  if (!ready) return <p className={styles.notice}>جاري التحميل…</p>;

  return (
    <div className={styles.root} data-order-section>
      {center.notice && (
        <p className={styles.notice} role="status">
          {center.notice}
        </p>
      )}
      <OrderEditors center={center} editable={editable} />
      {editable && (
        <SaveBar
          dirty={center.dirty}
          conflicts={center.conflicts}
          checking={center.checking}
          checkFailed={center.checkFailed}
          busy={center.busy}
          when={center.when}
          nextWorkStart={view.nextWorkStart}
          error={center.error}
          onWhen={center.setWhen}
          onShow={(c) => document.getElementById(BLOCK_OF[c.section] ?? ORDER_BLOCK_IDS.pull)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })}
          onSave={center.save}
          onDiscard={center.discard}
        />
      )}
    </div>
  );
}
