import React from 'react';

/** One honest sentence in a reused card's place when the viewer lacks the key its door asks for (C08). */
export function needsKey(key: string, what: string, card: string): React.ReactNode {
  return (
    <p className="text-sm text-[var(--sys-muted-foreground)]" data-needs-key={card}>
      {`بدها صلاحية ${key} عشان ${what}.`}
    </p>
  );
}
