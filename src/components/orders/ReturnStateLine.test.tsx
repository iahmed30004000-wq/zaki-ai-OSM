// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import React from 'react';
import { ReturnStateLine } from './ReturnStateLine';

afterEach(cleanup);

describe('the return state on the order card', () => {
  it('on the way back says «راجع من الكورير»', () => {
    render(<ReturnStateLine state={{ kind: 'ON_THE_WAY', receivedAt: null }} />);
    const line = screen.getByText('راجع من الكورير');
    expect(line.closest('p')?.getAttribute('dir')).toBe('rtl');
  });
  it('received says «وصل المخزن بتاريخ» with the receipt date', () => {
    render(<ReturnStateLine state={{ kind: 'RECEIVED', receivedAt: '2026-12-03T10:00:00Z' }} />);
    expect(screen.getByText(/وصل المخزن بتاريخ/).textContent).toMatch(/3/);
  });
  it('nothing for NONE, absent, or an older response', () => {
    const a = render(<ReturnStateLine state={{ kind: 'NONE', receivedAt: null }} />);
    expect(a.container.innerHTML).toBe('');
    const b = render(<ReturnStateLine />);
    expect(b.container.innerHTML).toBe('');
  });
  it('wraps on a phone: breaks long words, no fixed width', () => {
    const { container } = render(<ReturnStateLine state={{ kind: 'ON_THE_WAY', receivedAt: null }} />);
    expect(container.innerHTML).toContain('break-words');
    expect(container.innerHTML).not.toMatch(/w-\[\d+px\]|whitespace-nowrap/);
  });
  it('both cards are one component: the agent desk opens OrderDetailModal, whose shipping card draws the line, fed by the order door', () => {
    expect(readFileSync('src/components/screens/ConfirmationMineScreen.tsx', 'utf8')).toContain('OrderDetailModal');
    expect(readFileSync('src/components/orders/ShippingSection.tsx', 'utf8')).toContain('<ReturnStateLine state={order.returnState} />');
    expect(readFileSync('src/app/api/orders/[id]/route.ts', 'utf8')).toContain('returnStateOf');
  });
});
