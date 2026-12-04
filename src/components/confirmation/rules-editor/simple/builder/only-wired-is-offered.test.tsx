// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';

/**
 * «ولا شي بالمحرر ديكور» (A0c): the builder offers only what the registry marks WIRED. The registry is replaced by a copy in which ONE bucket, ONE ordering piece and ONE filter field are
 * PLANNED; the builder must stop offering exactly those, and nothing else changes.
 */
vi.mock('@/lib/confirmation-center/rules-engine/registry', async (original) => {
  const real = await original<typeof import('@/lib/confirmation-center/rules-engine/registry')>();
  const planned = <T extends { key: string; status: string }>(list: readonly T[], key: string): T[] => list.map((e) => (e.key === key ? { ...e, status: 'PLANNED' as const, proof: undefined } : e));
  return {
    ...real,
    BUCKETS: planned(real.BUCKETS, 'WINBACK_NEW'),
    SORT_PIECES: planned(real.SORT_PIECES, 'PROMISED_TIME'),
    FIELDS: planned(real.FIELDS, 'order.region'),
  };
});

import type { OptionsAnswer } from '../../data/types';
import { createHistory } from '../../pro/history';
import { clientContext } from '../state/context';
import { EMPTY_ENGINE_DOCUMENT } from '@/lib/confirmation-center/rules-engine/model';
import { RuleBuilderCard } from './RuleBuilderCard';
import { filterOffers } from './model';

const OPTIONS: OptionsAnswer = {
  storeId: 's1',
  fields: [
    { key: 'order.source', noun: 'ORDER', labelAr: 'المصدر', type: 'text', operators: ['in'], source: 'LIVE', options: [{ value: 'a', labelAr: 'أ' }] },
    { key: 'order.region', noun: 'ORDER', labelAr: 'المحافظة / المنطقة', type: 'id', operators: ['in'], source: 'LIVE', options: [{ value: 'r', labelAr: 'ر' }] },
  ],
};
afterEach(cleanup);

describe('only what the registry wires is offered', () => {
  const editor = { canEdit: true, draft: EMPTY_ENGINE_DOCUMENT, history: createHistory({ document: EMPTY_ENGINE_DOCUMENT, context: clientContext(new Date()) }), apply: () => ({ ok: true as const }) };

  it('draws no chip for a bucket that is PLANNED, and keeps the wired ones', () => {
    const { container } = render(<RuleBuilderCard editor={editor} options={OPTIONS} />);
    const buckets = [...container.querySelectorAll('[data-bucket]')].map((b) => b.getAttribute('data-bucket'));
    expect(buckets).toEqual(['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE', 'WINBACK_OLD', 'RETURNS']);
  });

  it('draws no ordering piece that is PLANNED in the picker', () => {
    const { container } = render(<RuleBuilderCard editor={editor} options={OPTIONS} />);
    fireEvent.click(container.querySelector('[data-bucket="NEW"]') as HTMLElement);
    const picker = screen.getByLabelText('أضف قطعة ترتيب');
    expect(within(picker).queryByText('الموعد الموعود')).toBeNull();
    expect(within(picker).getByText('الأقدم أول')).toBeTruthy();
  });

  it('offers no filter for a field that is PLANNED, even when the door lists it', () => {
    expect(filterOffers(OPTIONS).map((o) => o.field)).toEqual(['order.age', 'order.source', 'order.value']);
  });
});
