// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';

/** The slot mounts stage 6's card for the order, hands it the ordinary card as fallback, refreshes the desk on done, and has no price box. */
const { seen } = vi.hoisted(() => ({ seen: { props: null as null | { orderId: string; onDone: () => void; fallback: React.ReactNode } } }));
vi.mock('@/components/confirmation/winback/WinbackOrderCard', () => ({
  WinbackOrderCard: (p: { orderId: string; onDone: () => void; fallback: React.ReactNode }) => {
    seen.props = p;
    return <div data-testid="card">card {p.orderId}</div>;
  },
}));
import { WinbackSlot } from './WinbackSlot';

afterEach(() => { cleanup(); seen.props = null; });

describe('WinbackSlot', () => {
  it('renders the winback card for the order', () => {
    render(<WinbackSlot orderId="w1" onDone={() => {}} fallback={<p>ordinary</p>} />);
    expect(screen.getByTestId('card').textContent).toBe('card w1');
  });
  it('passes the ordinary card as the fallback', () => {
    render(<WinbackSlot orderId="w1" onDone={() => {}} fallback={<p>ordinary</p>} />);
    render(<>{seen.props!.fallback}</>);
    expect(screen.getByText('ordinary')).toBeTruthy();
  });
  it('onDone reloads the desk', () => {
    const reload = vi.fn();
    render(<WinbackSlot orderId="w1" onDone={reload} fallback={null} />);
    seen.props!.onDone();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('has no price input of its own', () => {
    const { container } = render(<WinbackSlot orderId="w1" onDone={() => {}} fallback={null} />);
    expect(container.querySelector('input,textarea')).toBeNull();
  });
});
