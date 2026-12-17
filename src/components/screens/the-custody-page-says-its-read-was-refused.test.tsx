// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * F-25 · A-083 — «عهدة المندوبين» SAYS WHEN ITS OWN READ WAS REFUSED.
 *
 * The page opens on `settlement.view` OR `settlement.review`; its read asks `settlement.view`. A role stored before the rule that
 * a key carries what it requires could hold the second alone: the read was refused and the screen kept its spinner for ever,
 * because the first-load branch returned before the error was drawn. Now the refusal is said, in the server's words (they name
 * the missing key), with a way to ask again.
 */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/finance/agents' }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));

import { AgentCustodyScreen } from './AgentCustodyScreen';

afterEach(cleanup);

describe('the custody page’s first read', () => {
  it('refused: the sentence that names the key, not «جارٍ التحميل…» for ever — and asking again reads again', async () => {
    apiJson.mockRejectedValueOnce(new Error('لا تملك صلاحية «عرض التسويات» (settlement.view). اطلبها من مدير النظام إن كانت من عملك.'));
    render(<AgentCustodyScreen />);
    const said = await screen.findByRole('alert');
    expect(said.textContent).toContain('settlement.view');
    expect(screen.queryByText(/جارٍ التحميل/)).toBeNull();

    apiJson.mockResolvedValueOnce({ agents: [], currencyCode: 'JOD', minorUnit: 3 });
    fireEvent.click(screen.getByRole('button', { name: 'جرّب مرة ثانية' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(apiJson).toHaveBeenCalledTimes(2);
  });
});
