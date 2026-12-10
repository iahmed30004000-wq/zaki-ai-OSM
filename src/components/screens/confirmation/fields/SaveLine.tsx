import React from 'react';
import { RiCheckLine } from '@remixicon/react';
import { SAVE_FAILED_WORDS } from '../InlineOrderEdit';

/** The line under a field after a save: «انحفظ» in green with the check icon, or the door's sentence (else «ما انحفظ — جرّبي كمان مرة») in red. */
export function SaveLine({ said }: { said: { ok: true } | { ok: false; message?: string } | null }) {
  if (!said) return null;
  return said.ok ? (
    <p role="status" data-save-line="ok" className="flex items-center gap-1 text-note text-[var(--sys-success)]">
      <RiCheckLine className="w-4 h-4" aria-hidden />
      انحفظ
    </p>
  ) : (
    <p role="status" data-save-line="failed" className="text-note text-[var(--sys-destructive)]">
      {said.message || SAVE_FAILED_WORDS}
    </p>
  );
}
