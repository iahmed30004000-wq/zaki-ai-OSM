import React from 'react';
import type { CenterConflict } from './types';
import styles from './order.module.css';

/** What the server's check refuses, said next to the row it names. The editor judges nothing: these are the validator's own sentences. */
export function RowConflicts({ items }: { items: readonly Pick<CenterConflict, 'code' | 'scopeAr' | 'messageAr'>[] }) {
  if (items.length === 0) return null;
  return (
    <ul className={styles.conflicts} role="alert" data-conflicts>
      {items.map((c, i) => (
        <li key={`${c.code}-${i}`} className={styles.conflict}>
          <span className={styles.conflictScope}>{c.scopeAr}</span>
          {' — '}
          {c.messageAr}
        </li>
      ))}
    </ul>
  );
}
