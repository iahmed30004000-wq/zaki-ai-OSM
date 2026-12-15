// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * S31 — «انتقلت للإدارة العامة»: the settings card of the partners, for a country whose money mode is ON.
 * The server marks its answer (`movedToErp`); the card then draws the banner (a link when the owner saved the ERP address, plain words when not),
 * keeps the list readable and switches its writing controls off. Without the marker the card is today's (see the older test of this card).
 */
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: vi.fn(), warn: vi.fn(), failed: vi.fn() }) }));
vi.mock('@/hooks/useCan', () => ({ useCan: (key: string) => key === 'finance.partners' }));

import { PartnersCard } from './PartnersCard';
import { MovedToErpBanner, movedToErpOf } from '@/components/finance/MovedToErpBanner';

const PARTNERS = [{ id: 'p1', name: 'شريك أ', sharePercent: 100, isActive: true, sortOrder: 0 }];
const moved = (link: string | null) => ({ code: 'MOVED_TO_ERP', error: 'الشركاء انتقلوا للإدارة العامة', banner: 'انتقلت للإدارة العامة', linkText: 'افتح الإدارة العامة', link });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the settings card', () => {
  it('with the marker and a link: the banner, an anchor that opens safely, the list read-only', async () => {
    api.mockResolvedValue({ partners: PARTNERS, sharesTotal: 100, movedToErp: moved('https://erp.example.com') });
    render(<PartnersCard />);
    const banner = await screen.findByTestId('moved-to-erp-banner');
    expect(banner.textContent).toContain('انتقلت للإدارة العامة');
    const a = banner.querySelector('a')!;
    expect(a.getAttribute('href')).toBe('https://erp.example.com');
    expect(a.getAttribute('rel')).toContain('noopener');
    await waitFor(() => expect((screen.getAllByLabelText('الاسم')[0] as HTMLInputElement).value).toBe('شريك أ'));
    expect((screen.getAllByLabelText('الاسم')[0] as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'حفظ' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('with the marker and no link: plain words, no anchor', async () => {
    api.mockResolvedValue({ partners: PARTNERS, sharesTotal: 100, movedToErp: moved(null) });
    render(<PartnersCard />);
    const banner = await screen.findByTestId('moved-to-erp-banner');
    expect(banner.querySelector('a')).toBeNull();
    expect(banner.textContent).toContain('العنوان لسا مش محفوظ');
  });

  it('without the marker: no banner and the controls are on', async () => {
    api.mockResolvedValue({ partners: PARTNERS, sharesTotal: 100 });
    render(<PartnersCard />);
    await waitFor(() => expect((screen.getAllByLabelText('الاسم')[0] as HTMLInputElement).value).toBe('شريك أ'));
    expect(screen.queryByTestId('moved-to-erp-banner')).toBeNull();
    expect((screen.getAllByLabelText('الاسم')[0] as HTMLInputElement).disabled).toBe(false);
  });
});

describe('the marker reader', () => {
  it('reads only a well-formed marker and never a link that is not http(s)', () => {
    expect(movedToErpOf(null)).toBeNull();
    expect(movedToErpOf({})).toBeNull();
    expect(movedToErpOf({ movedToErp: { banner: '' } })).toBeNull();
    expect(movedToErpOf({ movedToErp: moved('javascript:alert(1)') })?.link).toBeNull();
    expect(movedToErpOf({ movedToErp: moved('https://erp.example.com') })?.link).toBe('https://erp.example.com');
  });

  it('the banner component draws the link text', () => {
    render(<MovedToErpBanner moved={movedToErpOf({ movedToErp: moved('https://erp.example.com') })!} />);
    expect(screen.getByText('افتح الإدارة العامة')).toBeTruthy();
  });
});
