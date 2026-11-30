// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CUSTOM_CHOICE, DESIGN_CHOICES, DESIGN_ELEMENTS, LOCKED_REASON, WAYBILL_ELEMENTS } from '@/lib/waybill-print-settings';

/**
 * «صمّم بإيدك» AND «تصميمي» ON THE CARD: the button is on the card without hunting, for whoever may change the waybill
 * and nobody else; the editor is fetched when it is pressed; once a layout is saved «تصميمي» is offered without
 * anything being selected; and where this device's paper will not print it, the server's sentence is shown.
 */

const { apiJson, apiFetch, editor } = vi.hoisted(() => ({ apiJson: vi.fn(), apiFetch: vi.fn(), editor: { props: null as unknown } }));
vi.mock('@/lib/api-client', () => ({
  apiJson: (...a: unknown[]) => apiJson(...a),
  apiFetch: (...a: unknown[]) => apiFetch(...a),
  saidBy: async () => 'تعذّرت المعاينة',
}));
vi.mock('./waybill-editor/WaybillEditor', () => ({
  WaybillEditor: (props: { onSaved: () => void; onClose: () => void }) => {
    editor.props = props;
    return (
      <div role="dialog" aria-label="المحرّر">
        <button onClick={props.onSaved}>احفظ من المحرّر</button>
        <button onClick={props.onClose}>سكّر المحرّر</button>
      </div>
    );
  },
}));

import { WaybillPrintCard } from './WaybillPrintCard';
import { forgetLabelSize } from '@/components/labels/LabelSize';

const loaded = (designs: unknown[] = [...DESIGN_CHOICES], settings: Record<string, unknown> = { hide: [], logo: 'store' }) => ({
  settings, ownLogo: null, storeLogo: null, elements: WAYBILL_ELEMENTS, designElements: DESIGN_ELEMENTS, designs, lockedReason: LOCKED_REASON,
});

beforeEach(() => {
  vi.clearAllMocks();
  apiJson.mockImplementation(async () => loaded());
  apiFetch.mockImplementation(async () => new Response('<!DOCTYPE html><p>ورقة</p>', { status: 200 }));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  forgetLabelSize();
});

const designs = () => within(screen.getByRole('radiogroup', { name: 'تصميم البوليصة' })).getAllByRole('radio');
const card = async (mayManage = true) => {
  render(<WaybillPrintCard storeId="s1" mayManage={mayManage} />);
  await screen.findByText('البوليصة المطبوعة');
};

describe('«صمّم بإيدك»', () => {
  it('is on the card, and opens the editor with the card’s choices and this device’s paper', async () => {
    await card();
    expect(screen.queryByRole('dialog', { name: 'المحرّر' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'ملاحظة الزبون' }));
    fireEvent.click(screen.getByRole('button', { name: 'صمّم بإيدك' }));
    await screen.findByRole('dialog', { name: 'المحرّر' });
    expect(editor.props).toMatchObject({ storeId: 's1', hide: ['note'], logo: 'store', device: { width: 100, height: 150 } });
    fireEvent.click(screen.getByRole('button', { name: 'سكّر المحرّر' }));
    expect(screen.queryByRole('dialog', { name: 'المحرّر' })).toBeNull();
  });

  it('NEGATIVE: without geo.manage there is no button', async () => {
    await card(false);
    expect(screen.queryByRole('button', { name: 'صمّم بإيدك' })).toBeNull();
  });

  it('a save in the editor adds «تصميمي», selects nothing, and keeps what was being edited on the card', async () => {
    await card();
    expect(designs()).toHaveLength(3);
    fireEvent.click(screen.getByRole('checkbox', { name: 'ملاحظة الزبون' }));
    fireEvent.click(screen.getByRole('button', { name: 'صمّم بإيدك' }));
    await screen.findByRole('dialog', { name: 'المحرّر' });
    apiJson.mockImplementation(async () => loaded([...DESIGN_CHOICES, CUSTOM_CHOICE]));
    fireEvent.click(screen.getByRole('button', { name: 'احفظ من المحرّر' }));
    await waitFor(() => expect(designs().map((r) => r.textContent)).toEqual(['التصميم الأساسي', 'التصميم أ', 'التصميم ب', 'تصميمي']));
    expect(designs()[0].getAttribute('aria-checked')).toBe('true');
    expect((screen.getByRole('checkbox', { name: 'ملاحظة الزبون' }) as HTMLInputElement).checked).toBe(false);
    expect(apiJson.mock.calls.some((c) => c[1]?.method === 'PUT')).toBe(false);
  });
});

describe('«تصميمي» chosen', () => {
  it('previews it and shows why the paper of this device prints «التصميم الأساسي»', async () => {
    apiJson.mockImplementation(async () => loaded([...DESIGN_CHOICES, CUSTOM_CHOICE], { hide: [], logo: 'store', design: 'custom' }));
    const why = 'ما في «تصميمي» محفوظ للورق الطولي، فبينطبع عليه «التصميم الأساسي».';
    apiFetch.mockImplementation(async () => new Response('<p>ورقة</p>', { status: 200, headers: { 'X-Waybill-Note': encodeURIComponent(why) } }));
    await card();
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(why));
    expect(JSON.parse(apiFetch.mock.calls.at(-1)![1].body).design).toBe('custom');
    expect(screen.getByRole('checkbox', { name: 'بطاقة العرض (اسم العرض)' })).toBeTruthy();
  });

  it('with no note from the server there is none on the card', async () => {
    apiJson.mockImplementation(async () => loaded([...DESIGN_CHOICES, CUSTOM_CHOICE], { hide: [], logo: 'store', design: 'custom' }));
    await card();
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(screen.queryByRole('status')).toBeNull();
  });
});
