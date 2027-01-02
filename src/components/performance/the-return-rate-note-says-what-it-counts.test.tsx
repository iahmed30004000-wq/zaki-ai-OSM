// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { ReturnRateNote } from './ReturnRateNote';

afterEach(cleanup);

describe('the return-rate note (26/12)', () => {
  it('says how many of «returned» are only requests, the rate of the ones that are back, and why the courier’s figure is lower', () => {
    render(<ReturnRateNote returned={30} requested={10} receivedRate={20} />);
    const t = screen.getByTestId('return-rate-definitions').textContent ?? '';
    expect(t).toContain('10 من الـ30 لسا ما وصلوا للمستودع');
    expect(t).toContain('اللي رجع فعلاً بس: 20%');
    expect(t).toContain('كشوف شركة الشحن بتعطي نسبة أقل — غالباً'); // hedged: the company's own definition is not in the code
  });

  it('NEGATIVE: with no rate of the received ones (nothing decided) it does not invent one', () => {
    render(<ReturnRateNote returned={0} requested={0} receivedRate={null} />);
    expect(screen.getByTestId('return-rate-definitions').textContent).not.toContain('اللي رجع فعلاً بس');
  });
});
