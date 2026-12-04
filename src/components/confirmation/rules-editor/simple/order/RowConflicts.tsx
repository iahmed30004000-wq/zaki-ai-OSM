import React from 'react';
import type { CenterConflict } from './types';

/** What the server's check refuses, said next to the row it names. The editor judges nothing: these are the validator's own sentences. */
export function RowConflicts({ items }: { items: readonly Pick<CenterConflict, 'code' | 'scopeAr' | 'messageAr'>[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="zre-ord-conflicts" role="alert" data-conflicts>
      {items.map((c, i) => (
        <li key={`${c.code}-${i}`} className="zre-ord-conflict">
          <span className="zre-ord-conflict-scope">{c.scopeAr}</span>
          {' — '}
          {c.messageAr}
        </li>
      ))}
    </ul>
  );
}
