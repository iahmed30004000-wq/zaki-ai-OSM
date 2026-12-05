'use client';

import React from 'react';
import { RiLockLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { EARLY_BUCKET } from '@/lib/confirmation-center/settings-model';
import type { CenterSettings, PullBucket } from './types';
import { DEFAULT_ORDER, EARLY_ADD_AR, EARLY_HINT_AR, EARLY_REMOVE_AR, NEW_IS_LOCKED, ONE_ON_NEW, ORDER_REPLACES_TODAY, movedOrder, withEarly, withoutEarly } from '@/components/confirmation/rules/PullOrderEditor';
import { AS_TODAY, BUCKET_AR } from '@/components/confirmation/rules/words';
import { ReorderList, type ReorderItem } from './ReorderList';

/**
 * «ترتيب السحب» — THE PULL ORDER, BY DRAG (RE3e). The same value as today's page edits (`settings.pullOrder`, null = today's order of the queue), the same sentences, the same
 * `movedOrder` (the one place that knows «الجديد» never moves) — only the way to move a row changed: the grip, the keyboard sensor and Alt+↑/↓ in place of the arrow buttons.
 * «الجديد» is drawn before the list, locked: it has no grip and nothing can be dropped above it.
 */
export function PullOrder({ settings, canEdit, onChange }: { settings: CenterSettings; canEdit: boolean; onChange: (pullOrder: PullBucket[] | null) => void }) {
  const order = settings.pullOrder;

  return (
    <div className="zre-ord-root" data-pull-order>
      <p className="zre-ord-note">{ONE_ON_NEW}</p>
      {!order ? (
        <>
          <p className="zre-ord-text">{`${AS_TODAY}: ترتيب الطابور الحالي.`}</p>
          {canEdit && (
            <div className="zre-ord-actions">
              <Button variant="secondary" size="sm" onClick={() => onChange([...DEFAULT_ORDER])}>
                رتّبه إنت
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="zre-ord-locked" data-bucket={order[0]} data-locked>
            <RiLockLine className="zre-ord-lock-icon" aria-hidden />
            <span className="zre-ord-text">{`1. ${BUCKET_AR[order[0]]}`}</span>
            <span className="zre-ord-note">{NEW_IS_LOCKED}</span>
          </div>
          <ReorderList
            canEdit={canEdit}
            items={order.slice(1).map<ReorderItem>((bucket, i) => ({
              id: bucket,
              label: BUCKET_AR[bucket],
              mark: { 'data-bucket': bucket },
              children: <span className="zre-ord-row-title">{`${i + 2}. ${BUCKET_AR[bucket]}`}</span>,
            }))}
            // the list holds every row but «الجديد»: its places are one less than the order's
            onMove={(from, to) => onChange(movedOrder(order, from + 1, to + 1))}
          />
          <p className="zre-ord-warn">{ORDER_REPLACES_TODAY}</p>
          {order.includes(EARLY_BUCKET) && <p className="zre-ord-note">{EARLY_HINT_AR}</p>}
          {canEdit && (
            <div className="zre-ord-actions">
              <Button variant="secondary" size="sm" onClick={() => onChange(order.includes(EARLY_BUCKET) ? withoutEarly(order) : withEarly(order))}>
                {order.includes(EARLY_BUCKET) ? EARLY_REMOVE_AR : EARLY_ADD_AR}
              </Button>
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
