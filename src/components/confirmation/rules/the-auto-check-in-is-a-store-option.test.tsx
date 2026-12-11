// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), warn: vi.fn() }) }));

import { AutoCheckInCard, AUTO_CHECK_IN_DOOR } from './AutoCheckInCard';

const view = (over: Record<string, unknown> = {}) => ({ autoCheckIn: { storeId: 's1', enabled: true, canSwitch: true, unreadable: false, switchKeyLabel: 'تبديل الوضع', ...over } });
let stored = view();

beforeEach(() => {
  vi.clearAllMocks();
  stored = view();
  api.mockImplementation(async () => stored);
});
afterEach(cleanup);

describe('«بداية الدوام تلقائياً» is the store’s own switch in the rules editor', () => {
  it('shows ON as the default and one press sends { enabled: false } to its door', async () => {
    render(<AutoCheckInCard />);
    const toggle = await screen.findByRole('checkbox', { name: /بداية الدوام تلقائياً: شغّالة/ });
    stored = view({ enabled: false });
    fireEvent.click(toggle);
    await screen.findByRole('checkbox', { name: /بداية الدوام تلقائياً: موقّفة/ });
    const put = api.mock.calls.find((c) => c[1]?.method === 'PUT');
    expect(put?.[0]).toBe(AUTO_CHECK_IN_DOOR);
    expect(JSON.parse(put?.[1].body)).toEqual({ enabled: false });
  });

  it('NEGATIVE: without the key it only says what the store is on; an unreadable store stays off and shut', async () => {
    stored = view({ canSwitch: false });
    const { unmount } = render(<AutoCheckInCard />);
    expect(((await screen.findByRole('checkbox', { name: /بداية الدوام تلقائياً/ })) as HTMLInputElement).disabled).toBe(true);
    unmount();
    stored = view({ unreadable: true, enabled: false });
    render(<AutoCheckInCard />);
    await waitFor(() => expect(((screen.getByRole('checkbox', { name: /موقّفة/ })) as HTMLInputElement).disabled).toBe(true));
  });
});
