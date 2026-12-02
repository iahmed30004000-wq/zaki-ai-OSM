'use client';

import React from 'react';
import { RiLockLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import type { CenterSettings, PullBucket } from './types';
import { DEFAULT_ORDER, NEW_IS_LOCKED, ONE_ON_NEW, ORDER_REPLACES_TODAY, movedOrder } from '@/components/confirmation/rules/PullOrderEditor';
import { AS_TODAY, BUCKET_AR } from '@/components/confirmation/rules/words';
import { ReorderList, type ReorderItem } from './ReorderList';
import styles from './order.module.css';

/**
 * «ترتيب السحب» — THE PULL ORDER, BY DRAG (RE3e). The same value as today's page edits (`settings.pullOrder`, null = today's order of the queue), the same sentences, the same
 * `movedOrder` (the one place that knows «الجديد» never moves) — only the way to move a row changed: the grip, the keyboard sensor and Alt+↑/↓ in place of the arrow buttons.
 * «الجديد» is drawn before the list, locked: it has no grip and nothing can be dropped above it.
 */
export function PullOrder({ settings, canEdit, onChange }: { settings: CenterSettings; canEdit: boolean; onChange: (pullOrder: PullBucket[] | null) => void }) {
  const order = settings.pullOrder;

  return (
    <div className={styles.root} data-pull-order>
      <p className={styles.note}>{ONE_ON_NEW}</p>
      {!order ? (
        <>
          <p className={styles.text}>{`${AS_TODAY}: ترتيب الطابور الحالي.`}</p>
          {canEdit && (
            <div className={styles.actions}>
              <Button variant="secondary" size="sm" onClick={() => onChange([...DEFAULT_ORDER])}>
                رتّبه إنت
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={styles.locked} data-bucket={order[0]} data-locked>
            <RiLockLine className={styles.lockIcon} aria-hidden />
            <span className={styles.text}>{`1. ${BUCKET_AR[order[0]]}`}</span>
            <span className={styles.note}>{NEW_IS_LOCKED}</span>
          </div>
          <ReorderList
            canEdit={canEdit}
            items={order.slice(1).map<ReorderItem>((bucket, i) => ({
              id: bucket,
              label: BUCKET_AR[bucket],
              mark: { 'data-bucket': bucket },
              children: <span className={styles.rowTitle}>{`${i + 2}. ${BUCKET_AR[bucket]}`}</span>,
            }))}
            // the list holds every row but «الجديد»: its places are one less than the order's
            onMove={(from, to) => onChange(movedOrder(order, from + 1, to + 1))}
          />
          <p className={styles.warn}>{ORDER_REPLACES_TODAY}</p>
          {canEdit && (
            <div className={styles.actions}>
              <Button variant="secondary" size="sm" onClick={() => onChange(null)}>
                {`رجّعه ${AS_TODAY}`}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
