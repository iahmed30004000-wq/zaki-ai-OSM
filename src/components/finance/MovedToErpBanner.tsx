'use client';

import React from 'react';

/**
 * «انتقلت للإدارة العامة» — THE BANNER OF A CARD THAT LEFT THE ORDER SYSTEM (S31).
 *
 * Drawn only when the server says the country's money mode is ON (`movedToErp` in the answer of the partners doors); with it absent nothing is drawn and the card is exactly today's.
 * The words are the server's (`partners-moved.ts`), so the banner and the refusal of a write say the same sentence. The link is the ERP's address from the sealed setting, when the owner saved one;
 * with none the banner says it in plain words and draws no link. It opens in a new tab and carries no referrer.
 */
export interface MovedToErpInfo {
  banner: string;
  error?: string;
  linkText: string;
  link: string | null;
}

/** The part of an answer that carries the marker; anything that is not the marker's shape reads as «not moved». */
export function movedToErpOf(answer: unknown): MovedToErpInfo | null {
  const m = (answer as { movedToErp?: Partial<MovedToErpInfo> } | null | undefined)?.movedToErp;
  if (!m || typeof m.banner !== 'string' || !m.banner) return null;
  return {
    banner: m.banner,
    error: typeof m.error === 'string' ? m.error : undefined,
    linkText: typeof m.linkText === 'string' && m.linkText ? m.linkText : '',
    link: typeof m.link === 'string' && /^https?:\/\//.test(m.link) ? m.link : null,
  };
}

export function MovedToErpBanner({ moved }: { moved: MovedToErpInfo }) {
  return (
    <div
      role="status"
      data-testid="moved-to-erp-banner"
      className="mb-3 rounded-lg border border-[var(--sys-warning-border)] bg-[var(--sys-warning-soft)] p-3 text-sm text-[var(--sys-foreground)]"
    >
      <p className="font-bold">{moved.banner}</p>
      {moved.error && <p className="mt-1 text-note text-[var(--sys-muted-foreground)]">{moved.error}</p>}
      {moved.link ? (
        <a href={moved.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block font-bold text-[var(--sys-primary)] hover:underline">
          {moved.linkText || moved.link}
        </a>
      ) : (
        <p className="mt-1 text-note text-[var(--sys-muted-foreground)]">افتحها من موقع الإدارة العامة (العنوان لسا مش محفوظ بإعدادات الربط).</p>
      )}
    </div>
  );
}
