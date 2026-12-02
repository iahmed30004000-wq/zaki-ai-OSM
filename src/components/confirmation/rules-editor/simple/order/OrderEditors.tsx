'use client';

import React from 'react';
import type { useCenter } from '@/components/confirmation/rules/useCenter';
import type { CenterSettings } from './types';
import { planSummary, pullOrderSummary } from '@/components/confirmation/rules/words';
import { PlanOrder } from './PlanOrder';
import { PullOrder } from './PullOrder';
import { RolesOrder } from './RolesOrder';
import styles from './order.module.css';

/** Where each of the three blocks stands, by the id «ورجيني» scrolls to. */
export const ORDER_BLOCK_IDS = { pull: 'order-pull', roles: 'order-roles', plan: 'order-plan' } as const;

/**
 * THE THREE ORDERINGS OF THE SIMPLE EDITOR, ON ONE DRAFT (RE3e): the pull order, the roles of the cycle, the attempts of the no-answer plan. They are given the page's `useCenter()` —
 * the draft, the server's check and the save are the old page's own; nothing here fetches, writes or checks. The order of the blocks is fixed.
 */
export function OrderEditors({ center, editable }: { center: ReturnType<typeof useCenter>; editable: boolean }) {
  const { view, draft } = center;
  if (!view || !draft) return null;
  const set = (patch: Partial<CenterSettings>) => center.setDraft({ ...draft, settings: { ...draft.settings, ...patch } });

  return (
    <>
      <section id={ORDER_BLOCK_IDS.pull} className={styles.block} data-order-block="pull" aria-label="ترتيب السحب">
        <h2 className={styles.title}>ترتيب السحب</h2>
        <p className={styles.summary} data-section-summary>
          {pullOrderSummary(draft.settings)}
        </p>
        <PullOrder settings={draft.settings} canEdit={editable} onChange={(pullOrder) => set({ pullOrder })} />
      </section>

      <section id={ORDER_BLOCK_IDS.roles} className={styles.block} data-order-block="roles" aria-label="الأدوار وقواعد كل دور">
        <h2 className={styles.title}>الأدوار وقواعد كل دور</h2>
        <p className={styles.summary} data-section-summary>
          {view.desk.map((a) => a.name).join('، ')}
        </p>
        <RolesOrder desk={view.desk} seats={draft.seats} canEdit={editable} conflicts={center.conflicts} onSeats={(seats) => center.setDraft({ ...draft, seats })} />
      </section>

      <section id={ORDER_BLOCK_IDS.plan} className={styles.block} data-order-block="plan" aria-label="خطة «لا رد»">
        <h2 className={styles.title}>خطة «لا رد»</h2>
        <p className={styles.summary} data-section-summary>
          {planSummary(draft.settings)}
        </p>
        <PlanOrder settings={draft.settings} view={view} conflicts={center.conflicts.filter((c) => c.section === 'plan')} canEdit={editable} onChange={(noAnswerPlan) => set({ noAnswerPlan })} />
      </section>
    </>
  );
}
