// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { ACTIONS, BUCKETS, wiredOnly, EVENTS, FIELDS, OPERATORS, SORT_PIECES } from '@/lib/confirmation-center/rules-engine/registry';
import { QuotaRow } from './QuotaRow';

/** WB-CUSTOM (3): the win-back baskets are WIRED, so the editor offers them wherever the quota piece lists baskets — a quota per basket for the owner to fill, nothing written for her. */
afterEach(cleanup);

describe('the winback baskets are selectable under the quota piece', () => {
  it('the three baskets are WIRED, and the generic QUOTA action is too', () => {
    const wired = wiredOnly({ fields: FIELDS, buckets: BUCKETS, operators: OPERATORS, sortPieces: SORT_PIECES, actions: ACTIONS, events: EVENTS });
    expect(wired.buckets.map((b) => b.key)).toEqual(expect.arrayContaining(['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS']));
    expect(wired.actions.map((a) => a.key)).toContain('QUOTA');
  });

  it('a row per chosen winback basket, by its Arabic name, with no number pre-filled', () => {
    render(<QuotaRow buckets={['WINBACK_NEW', 'WINBACK_OLD', 'RETURNS']} limits={{}} onChange={vi.fn()} />);
    for (const name of [/استرجاع جديد/, /استرجاع قديم/, /المرتجع/]) expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    for (const box of screen.queryAllByRole('spinbutton')) expect((box as HTMLInputElement).value).toBe('');
  });
});
