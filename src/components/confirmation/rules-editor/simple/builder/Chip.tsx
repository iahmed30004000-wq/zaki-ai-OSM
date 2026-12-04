import React from 'react';
import { Button } from '@/components/ui/Button';

/** One toggle chip of the builder: a real button, pressed or not; greyed with its reason as the tooltip when the engine refuses the choice. */
export function Chip({ on, label, blockedAr, onClick, children, ...rest }: { on: boolean; label: string; blockedAr?: string | null; onClick: () => void; children?: React.ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>) {
  return (
    <Button variant="secondary" className="zre-bld-chip" aria-pressed={on} aria-label={blockedAr ? `${label} — ${blockedAr}` : label} disabled={!!blockedAr} title={blockedAr ?? undefined} onClick={onClick} {...rest}>
      {children ?? label}
    </Button>
  );
}
